package com.broandbro.qrapp.service.motion;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Turns one AI-generated 2×2 "sprite atlas" into independently animatable layers.
 *
 * <p>The atlas is requested on a flat key colour (see {@code RetailMotionPromptBuilder}):
 * <pre>
 *   ┌──────────┬──────────┐
 *   │  hero    │ companion│
 *   ├──────────┼──────────┤
 *   │companion │  pieces  │
 *   └──────────┴──────────┘
 * </pre>
 * For each cell the background is removed by flood-filling from the cell border (so a
 * key-coloured detail <em>inside</em> a product is never punched out), edges are
 * un-mixed from the key colour to avoid halos, stray specks are dropped, and the subject
 * is trimmed. The pieces cell is split into its individual connected pieces so every chip,
 * crumb or ice cube can fly on its own path. A colour palette is sampled from the hero so the
 * stage, glow and light rays match the actual products without any per-category presets.
 *
 * <p>Works with any provider: if the image already carries real transparency, that alpha is
 * used directly. Pure JDK, no Spring, so it is unit-testable without a context.
 */
public final class MotionAtlasProcessor {

    /** Key-colour distance below which a pixel is certainly background. */
    static final double KEY_CLEAR = 42;
    /** Key-colour distance above which an edge pixel is fully opaque. */
    static final double KEY_SOLID = 118;
    /** Background ring standard deviation above which we refuse the cell (background not flat). */
    static final double MAX_BACKGROUND_NOISE = 34;

    static final int HERO_MAX_SIDE = 640;
    static final int COMPANION_MAX_SIDE = 448;
    static final int PIECE_MAX_SIDE = 192;
    static final int MAX_PIECES = 7;

    private MotionAtlasProcessor() {
    }

    // ── Public model ─────────────────────────────────────────────────────────

    public record Layer(byte[] png, int width, int height, double coverage) {
    }

    public record Palette(String light, String base, String deep, String accent, String glow) {
    }

    public record Result(Layer hero, Layer left, Layer right, List<Layer> pieces, Palette palette) {
    }

    /** Thrown when the generated atlas cannot produce clean, complete layers. */
    public static final class RejectedAtlasException extends RuntimeException {
        public RejectedAtlasException(String message) {
            super(message);
        }
    }

    // ── Entry point ──────────────────────────────────────────────────────────

    public static Result process(byte[] atlasBytes) {
        BufferedImage atlas = decode(atlasBytes);
        int w = atlas.getWidth();
        int h = atlas.getHeight();
        if (w < 256 || h < 256) {
            throw new RejectedAtlasException("Generated artwork is too small (" + w + "×" + h + ")");
        }
        double aspect = (double) w / h;
        if (aspect < 0.8 || aspect > 1.25) {
            throw new RejectedAtlasException("Generated artwork is not a square sprite sheet");
        }
        int cw = w / 2;
        int ch = h / 2;
        BufferedImage[] cells = {
                atlas.getSubimage(0, 0, cw, ch),
                atlas.getSubimage(cw, 0, w - cw, ch),
                atlas.getSubimage(0, ch, cw, h - ch),
                atlas.getSubimage(cw, ch, w - cw, h - ch),
        };

        Cutout hero = cutOut(cells[0], "hero product");
        requireSubject(hero, "hero product", 0.06, 0.82);
        Cutout left = cutOut(cells[1], "first companion");
        requireSubject(left, "first companion", 0.03, 0.82);
        Cutout right = cutOut(cells[2], "second companion");
        requireSubject(right, "second companion", 0.03, 0.82);
        Cutout pieces = cutOut(cells[3], "loose pieces");

        Palette palette = samplePalette(hero.image);
        return new Result(
                toLayer(trim(hero.image), HERO_MAX_SIDE, hero.coverage),
                toLayer(trim(left.image), COMPANION_MAX_SIDE, left.coverage),
                toLayer(trim(right.image), COMPANION_MAX_SIDE, right.coverage),
                splitPieces(pieces.image),
                palette);
    }

    // ── Background removal ───────────────────────────────────────────────────

    private record Cutout(BufferedImage image, double coverage, double edgeTouch) {
    }

    private static Cutout cutOut(BufferedImage cell, String label) {
        int w = cell.getWidth();
        int h = cell.getHeight();
        int[] argb = cell.getRGB(0, 0, w, h, null, 0, w);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        int[] result = new int[argb.length];

        if (hasRealTransparency(cell, argb)) {
            System.arraycopy(argb, 0, result, 0, argb.length);
        } else {
            int[] key = estimateKey(argb, w, h, label);
            double[] dist = new double[argb.length];
            for (int i = 0; i < argb.length; i++) {
                dist[i] = colourDistance(argb[i], key);
            }
            boolean[] background = floodBackground(dist, w, h);
            for (int i = 0; i < argb.length; i++) {
                if (background[i]) {
                    result[i] = 0;
                    continue;
                }
                int x = i % w;
                int y = i / w;
                boolean edge = touchesBackground(background, x, y, w, h, 2);
                double alpha = 1.0;
                if (edge) {
                    alpha = clamp((dist[i] - KEY_CLEAR) / (KEY_SOLID - KEY_CLEAR));
                }
                result[i] = alpha >= 0.999 ? (0xFF000000 | (argb[i] & 0xFFFFFF)) : unmix(argb[i], key, alpha);
            }
        }
        dropSpecks(result, w, h, Math.max(24, (int) (w * h * 0.0012)));
        out.setRGB(0, 0, w, h, result, 0, w);
        return new Cutout(out, coverage(result), edgeTouch(result, w, h));
    }

    private static boolean hasRealTransparency(BufferedImage cell, int[] argb) {
        if (!cell.getColorModel().hasAlpha()) return false;
        int clear = 0;
        for (int px : argb) {
            if ((px >>> 24) < 16) clear++;
        }
        return clear > argb.length * 0.10;
    }

    /** Median colour of a 4-pixel ring around the cell; refuses busy (non-flat) backgrounds. */
    private static int[] estimateKey(int[] argb, int w, int h, String label) {
        List<Integer> ring = new ArrayList<>();
        int band = 4;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (x < band || y < band || x >= w - band || y >= h - band) ring.add(argb[y * w + x]);
            }
        }
        int[] r = ring.stream().mapToInt(p -> (p >> 16) & 0xFF).sorted().toArray();
        int[] g = ring.stream().mapToInt(p -> (p >> 8) & 0xFF).sorted().toArray();
        int[] b = ring.stream().mapToInt(p -> p & 0xFF).sorted().toArray();
        int[] key = {r[r.length / 2], g[g.length / 2], b[b.length / 2]};
        // Most of the ring must be close to the key; a product bleeding into the ring is allowed.
        long near = ring.stream().filter(p -> colourDistance(p, key) < KEY_CLEAR).count();
        if (near < ring.size() * 0.55) {
            throw new RejectedAtlasException("The " + label + " does not sit on a flat background");
        }
        double variance = ring.stream()
                .filter(p -> colourDistance(p, key) < KEY_SOLID)
                .mapToDouble(p -> Math.pow(colourDistance(p, key), 2))
                .average().orElse(0);
        if (Math.sqrt(variance) > MAX_BACKGROUND_NOISE) {
            throw new RejectedAtlasException("The " + label + " background is too noisy to cut out cleanly");
        }
        return key;
    }

    /** Background = pixels connected to the cell border whose colour is near the key. */
    private static boolean[] floodBackground(double[] dist, int w, int h) {
        boolean[] bg = new boolean[dist.length];
        ArrayDeque<Integer> queue = new ArrayDeque<>();
        for (int x = 0; x < w; x++) {
            seed(dist, bg, queue, x, 0, w);
            seed(dist, bg, queue, x, h - 1, w);
        }
        for (int y = 0; y < h; y++) {
            seed(dist, bg, queue, 0, y, w);
            seed(dist, bg, queue, w - 1, y, w);
        }
        while (!queue.isEmpty()) {
            int i = queue.poll();
            int x = i % w;
            int y = i / w;
            if (x > 0) seed(dist, bg, queue, x - 1, y, w);
            if (x < w - 1) seed(dist, bg, queue, x + 1, y, w);
            if (y > 0) seed(dist, bg, queue, x, y - 1, w);
            if (y < h - 1) seed(dist, bg, queue, x, y + 1, w);
        }
        return bg;
    }

    private static void seed(double[] dist, boolean[] bg, ArrayDeque<Integer> queue, int x, int y, int w) {
        int i = y * w + x;
        if (!bg[i] && dist[i] < KEY_CLEAR) {
            bg[i] = true;
            queue.add(i);
        }
    }

    private static boolean touchesBackground(boolean[] bg, int x, int y, int w, int h, int radius) {
        for (int dy = -radius; dy <= radius; dy++) {
            for (int dx = -radius; dx <= radius; dx++) {
                int nx = x + dx;
                int ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                if (bg[ny * w + nx]) return true;
            }
        }
        return false;
    }

    /** Removes the key colour that was blended into a semi-transparent edge pixel (no halos). */
    static int unmix(int px, int[] key, double alpha) {
        if (alpha <= 0.02) return 0;
        int r = (px >> 16) & 0xFF;
        int g = (px >> 8) & 0xFF;
        int b = px & 0xFF;
        int ur = clampByte((r - (1 - alpha) * key[0]) / alpha);
        int ug = clampByte((g - (1 - alpha) * key[1]) / alpha);
        int ub = clampByte((b - (1 - alpha) * key[2]) / alpha);
        int a = clampByte(alpha * 255);
        return (a << 24) | (ur << 16) | (ug << 8) | ub;
    }

    /** Clears opaque islands smaller than {@code minArea} (JPEG noise, stray key-colour specks). */
    private static void dropSpecks(int[] argb, int w, int h, int minArea) {
        int[] labels = new int[argb.length];
        List<int[]> components = label(argb, w, h, labels, 24);
        boolean[] drop = new boolean[components.size() + 1];
        for (int c = 0; c < components.size(); c++) {
            drop[c + 1] = components.get(c)[0] < minArea;
        }
        for (int i = 0; i < argb.length; i++) {
            if (labels[i] != 0 && drop[labels[i]]) argb[i] = 0;
        }
    }

    /**
     * 4-connected labelling of pixels with alpha above {@code threshold}.
     * Returns, per component, {area, minX, minY, maxX, maxY}; labels are 1-based.
     */
    private static List<int[]> label(int[] argb, int w, int h, int[] labels, int threshold) {
        List<int[]> components = new ArrayList<>();
        ArrayDeque<Integer> queue = new ArrayDeque<>();
        for (int start = 0; start < argb.length; start++) {
            if (labels[start] != 0 || (argb[start] >>> 24) <= threshold) continue;
            int id = components.size() + 1;
            int[] box = {0, Integer.MAX_VALUE, Integer.MAX_VALUE, -1, -1};
            labels[start] = id;
            queue.add(start);
            while (!queue.isEmpty()) {
                int i = queue.poll();
                int x = i % w;
                int y = i / w;
                box[0]++;
                box[1] = Math.min(box[1], x);
                box[2] = Math.min(box[2], y);
                box[3] = Math.max(box[3], x);
                box[4] = Math.max(box[4], y);
                int[] next = {x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1};
                for (int n : next) {
                    if (n >= 0 && labels[n] == 0 && (argb[n] >>> 24) > threshold) {
                        labels[n] = id;
                        queue.add(n);
                    }
                }
            }
            components.add(box);
        }
        return components;
    }

    // ── Validation ───────────────────────────────────────────────────────────

    private static void requireSubject(Cutout cut, String label, double minCoverage, double maxCoverage) {
        if (cut.coverage < minCoverage) {
            throw new RejectedAtlasException("The " + label + " is missing or too small");
        }
        if (cut.coverage > maxCoverage) {
            throw new RejectedAtlasException("The " + label + " fills its whole cell; background was not separated");
        }
        if (cut.edgeTouch > 0.06) {
            throw new RejectedAtlasException("The " + label + " is cut off at the edge of its cell");
        }
    }

    private static double coverage(int[] argb) {
        long opaque = Arrays.stream(argb).filter(p -> (p >>> 24) > 128).count();
        return (double) opaque / argb.length;
    }

    /** Fraction of the cell border occupied by the subject (a cropped product touches its border). */
    private static double edgeTouch(int[] argb, int w, int h) {
        int touching = 0;
        int total = 0;
        for (int x = 0; x < w; x++) {
            total += 2;
            if ((argb[x] >>> 24) > 128) touching++;
            if ((argb[(h - 1) * w + x] >>> 24) > 128) touching++;
        }
        for (int y = 0; y < h; y++) {
            total += 2;
            if ((argb[y * w] >>> 24) > 128) touching++;
            if ((argb[y * w + w - 1] >>> 24) > 128) touching++;
        }
        return (double) touching / total;
    }

    // ── Pieces ───────────────────────────────────────────────────────────────

    private static List<Layer> splitPieces(BufferedImage cell) {
        int w = cell.getWidth();
        int h = cell.getHeight();
        int[] argb = cell.getRGB(0, 0, w, h, null, 0, w);
        int[] labels = new int[argb.length];
        List<int[]> components = label(argb, w, h, labels, 24);
        int minArea = Math.max(120, (int) (w * h * 0.0025));
        List<Integer> ids = new ArrayList<>();
        for (int c = 0; c < components.size(); c++) {
            int[] box = components.get(c);
            boolean touchesEdge = box[1] == 0 || box[2] == 0 || box[3] == w - 1 || box[4] == h - 1;
            if (box[0] >= minArea && !touchesEdge) ids.add(c);
        }
        ids.sort(Comparator.comparingInt((Integer c) -> components.get(c)[0]).reversed());
        List<Layer> pieces = new ArrayList<>();
        for (int c : ids.subList(0, Math.min(MAX_PIECES, ids.size()))) {
            int[] box = components.get(c);
            int pad = 3;
            int x0 = Math.max(0, box[1] - pad);
            int y0 = Math.max(0, box[2] - pad);
            int x1 = Math.min(w - 1, box[3] + pad);
            int y1 = Math.min(h - 1, box[4] + pad);
            int pw = x1 - x0 + 1;
            int ph = y1 - y0 + 1;
            BufferedImage piece = new BufferedImage(pw, ph, BufferedImage.TYPE_INT_ARGB);
            for (int y = y0; y <= y1; y++) {
                for (int x = x0; x <= x1; x++) {
                    int i = y * w + x;
                    // Keep this piece's own pixels plus soft edge pixels next to it, nothing from neighbours.
                    if (labels[i] == c + 1 || (labels[i] == 0 && (argb[i] >>> 24) > 0)) {
                        piece.setRGB(x - x0, y - y0, argb[i]);
                    }
                }
            }
            pieces.add(toLayer(piece, PIECE_MAX_SIDE, (double) box[0] / (w * h)));
        }
        return pieces;
    }

    // ── Palette ──────────────────────────────────────────────────────────────

    /**
     * Dominant chromatic hue of the hero, weighted by saturation and brightness. Packaging
     * colours drive the stage, so a red chips packet gets a warm stage and a blue bottle a
     * cool one, with no per-category configuration.
     */
    static Palette samplePalette(BufferedImage hero) {
        double[] weight = new double[36];
        double[][] sum = new double[36][3];
        int w = hero.getWidth();
        int h = hero.getHeight();
        int step = Math.max(1, Math.min(w, h) / 160);
        for (int y = 0; y < h; y += step) {
            for (int x = 0; x < w; x += step) {
                int px = hero.getRGB(x, y);
                if ((px >>> 24) < 200) continue;
                float[] hsb = java.awt.Color.RGBtoHSB((px >> 16) & 0xFF, (px >> 8) & 0xFF, px & 0xFF, null);
                double wgt = hsb[1] * hsb[1] * Math.min(1, hsb[2] * 1.4);
                if (hsb[1] < 0.22 || hsb[2] < 0.18) continue;
                int bin = Math.min(35, (int) (hsb[0] * 36));
                weight[bin] += wgt;
                sum[bin][0] += ((px >> 16) & 0xFF) * wgt;
                sum[bin][1] += ((px >> 8) & 0xFF) * wgt;
                sum[bin][2] += (px & 0xFF) * wgt;
            }
        }
        int best = -1;
        for (int i = 0; i < 36; i++) {
            // Smooth over neighbouring bins so a hue split across a boundary still wins.
            if (best < 0 || smoothed(weight, i) > smoothed(weight, best)) best = i;
        }
        int[] accent;
        if (best < 0 || weight[best] <= 0) {
            accent = new int[]{0xE8, 0x4A, 0x3C};
        } else {
            accent = new int[]{
                    (int) (sum[best][0] / weight[best]),
                    (int) (sum[best][1] / weight[best]),
                    (int) (sum[best][2] / weight[best])};
        }
        float[] hsb = java.awt.Color.RGBtoHSB(accent[0], accent[1], accent[2], null);
        int vivid = java.awt.Color.HSBtoRGB(hsb[0], Math.max(0.55f, hsb[1]), Math.max(0.72f, hsb[2]));
        int[] v = {(vivid >> 16) & 0xFF, (vivid >> 8) & 0xFF, vivid & 0xFF};
        return new Palette(
                hex(mix(v, new int[]{255, 255, 255}, 0.86)),
                hex(mix(v, new int[]{255, 255, 255}, 0.55)),
                hex(mix(v, new int[]{20, 12, 10}, 0.38)),
                hex(v),
                hex(mix(v, new int[]{255, 244, 214}, 0.35)));
    }

    private static double smoothed(double[] weight, int i) {
        return weight[i] + 0.5 * weight[(i + 35) % 36] + 0.5 * weight[(i + 1) % 36];
    }

    // ── Output ───────────────────────────────────────────────────────────────

    private static BufferedImage trim(BufferedImage image) {
        int w = image.getWidth();
        int h = image.getHeight();
        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if ((image.getRGB(x, y) >>> 24) > 8) {
                    minX = Math.min(minX, x);
                    minY = Math.min(minY, y);
                    maxX = Math.max(maxX, x);
                    maxY = Math.max(maxY, y);
                }
            }
        }
        if (maxX < 0) return image;
        int pad = 6;
        minX = Math.max(0, minX - pad);
        minY = Math.max(0, minY - pad);
        maxX = Math.min(w - 1, maxX + pad);
        maxY = Math.min(h - 1, maxY + pad);
        return image.getSubimage(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }

    private static Layer toLayer(BufferedImage image, int maxSide, double coverage) {
        BufferedImage scaled = image;
        int longest = Math.max(image.getWidth(), image.getHeight());
        if (longest > maxSide) {
            double s = (double) maxSide / longest;
            int nw = Math.max(1, (int) Math.round(image.getWidth() * s));
            int nh = Math.max(1, (int) Math.round(image.getHeight() * s));
            scaled = new BufferedImage(nw, nh, BufferedImage.TYPE_INT_ARGB);
            Graphics2D g = scaled.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.drawImage(image, 0, 0, nw, nh, null);
            g.dispose();
        } else if (image.getType() != BufferedImage.TYPE_INT_ARGB) {
            scaled = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_ARGB);
            Graphics2D g = scaled.createGraphics();
            g.drawImage(image, 0, 0, null);
            g.dispose();
        }
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(scaled, "png", out);
            return new Layer(out.toByteArray(), scaled.getWidth(), scaled.getHeight(), round(coverage));
        } catch (IOException e) {
            throw new IllegalStateException("Could not encode motion layer", e);
        }
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    private static BufferedImage decode(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            throw new RejectedAtlasException("No artwork was returned");
        }
        try {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(bytes));
            if (image == null) throw new RejectedAtlasException("Generated artwork could not be decoded");
            return image;
        } catch (IOException e) {
            throw new RejectedAtlasException("Generated artwork could not be decoded");
        }
    }

    static double colourDistance(int px, int[] key) {
        int dr = ((px >> 16) & 0xFF) - key[0];
        int dg = ((px >> 8) & 0xFF) - key[1];
        int db = (px & 0xFF) - key[2];
        // Weighted Euclidean ("redmean"-like) is closer to perceived difference than plain RGB.
        return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / 3.0;
    }

    private static int[] mix(int[] a, int[] b, double t) {
        return new int[]{
                (int) Math.round(a[0] + (b[0] - a[0]) * t),
                (int) Math.round(a[1] + (b[1] - a[1]) * t),
                (int) Math.round(a[2] + (b[2] - a[2]) * t)};
    }

    private static String hex(int[] rgb) {
        return String.format(Locale.ROOT, "#%02x%02x%02x", rgb[0], rgb[1], rgb[2]);
    }

    private static double clamp(double v) {
        return Math.max(0, Math.min(1, v));
    }

    private static int clampByte(double v) {
        return (int) Math.max(0, Math.min(255, Math.round(v)));
    }

    private static double round(double v) {
        return Math.round(v * 1000) / 1000.0;
    }
}
