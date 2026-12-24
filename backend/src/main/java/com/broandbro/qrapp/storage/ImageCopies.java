package com.broandbro.qrapp.storage;

import net.coobird.thumbnailator.Thumbnails;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Small copies of menu and category photos. The originals are 1.5-2 MB, far too heavy for a phone.
 * Copies sit next to the original: {@code a.png} has {@code a.w240.jpg}, {@code a.w480.jpg} and
 * {@code a.w1024.jpg}. The app builds those names itself, see {@code smallImage.js}.
 */
public final class ImageCopies {
    public static final int[] WIDTHS = {240, 480, 1024};
    public static final List<String> FOLDERS = List.of("locations/menu-images/", "categories/");
    private static final Pattern COPY = Pattern.compile(".*\\.w\\d+\\.jpg$");

    public record Copy(String key, byte[] bytes, String contentType) {}

    private ImageCopies() {}

    /** Photos only. Motion artwork layers rely on transparency and exact size. */
    public static boolean needsCopies(String key) {
        return key != null && FOLDERS.stream().anyMatch(key::startsWith) && !key.contains("/motion/")
                && key.matches("(?i).+\\.(png|jpe?g)$") && !COPY.matcher(key).matches();
    }

    public static List<String> keysFor(String key) {
        String base = key.substring(0, key.lastIndexOf('.'));
        List<String> keys = new ArrayList<>();
        for (int width : WIDTHS) keys.add(base + ".w" + width + ".jpg");
        return keys;
    }

    public static List<Copy> make(String key, byte[] original) throws IOException {
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(original));
        if (image == null) throw new IOException("Unreadable image");
        boolean transparent = hasTransparency(image);
        List<String> keys = keysFor(key);
        List<Copy> copies = new ArrayList<>();
        for (int i = 0; i < WIDTHS.length; i++) {
            BufferedImage sized = image.getWidth() <= WIDTHS[i] ? image
                    : Thumbnails.of(image).width(WIDTHS[i]).keepAspectRatio(true).asBufferedImage();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (transparent) {
                // Browsers follow the content type, so a cut-out stays see-through under the same name.
                ImageIO.write(sized, "png", out);
                copies.add(new Copy(keys.get(i), out.toByteArray(), "image/png"));
            } else {
                Thumbnails.of(opaque(sized)).scale(1).outputFormat("jpg").outputQuality(0.8).toOutputStream(out);
                copies.add(new Copy(keys.get(i), out.toByteArray(), "image/jpeg"));
            }
        }
        return copies;
    }

    private static BufferedImage opaque(BufferedImage image) {
        BufferedImage flat = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = flat.createGraphics();
        graphics.drawImage(image, 0, 0, Color.WHITE, null);
        graphics.dispose();
        return flat;
    }

    private static boolean hasTransparency(BufferedImage image) {
        if (!image.getColorModel().hasAlpha()) return false;
        for (int y = 0; y < image.getHeight(); y += 4)
            for (int x = 0; x < image.getWidth(); x += 4)
                if ((image.getRGB(x, y) >>> 24) < 250) return true;
        return false;
    }
}
