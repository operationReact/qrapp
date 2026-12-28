package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.InvoiceConfigurationService;
import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Who signs for Bro & Bro: the director chosen in Company documents or, until one is chosen, the signature already on the invoices. */
@Component
public class CompanySignature {
    static final String NAME = "VANGAPANDU PEDDIRAJU", TITLE = "Director";
    private static final int WIDTH = 900, HEIGHT = 300, PAPER = 215;
    private static final long MAX_PIXELS = 40_000_000;
    private static final Logger log = LoggerFactory.getLogger(CompanySignature.class);

    private final JdbcTemplate db;
    private final InvoiceConfigurationService invoices;

    public CompanySignature(JdbcTemplate db, InvoiceConfigurationService invoices) {
        this.db = db;
        this.invoices = invoices;
    }

    /** A null picture means no signature is saved anywhere yet. */
    record Signer(String name, String title, byte[] picture) {}

    /** The director chosen in Company documents, who agreed to sign agreements; null when nobody is chosen. */
    Signer chosen() {
        var rows = db.queryForList("SELECT name, title, signature FROM company_director WHERE signs");
        return rows.isEmpty() ? null : new Signer((String) rows.get(0).get("name"), (String) rows.get(0).get("title"), (byte[]) rows.get(0).get("signature"));
    }

    Signer current() {
        var director = chosen();
        return director == null ? new Signer(NAME, TITLE, picture()) : director;
    }

    /** The picture from the invoice settings, or null when there isn't one that can be read. */
    private byte[] picture() {
        try {
            var stored = invoices.readAsset("signature");
            return stored.isEmpty() ? null : tidy(stored.get().bytes());
        } catch (IOException | RuntimeException ex) {
            log.warn("The invoice signature couldn't be read: {}", ex.getClass().getSimpleName());
            return null;
        }
    }

    /** Puts it on white paper, cuts the empty space around it and makes it the size of a drawn signature. */
    static byte[] tidy(byte[] file) throws IOException {
        BufferedImage image;
        try (var in = ImageIO.createImageInputStream(new ByteArrayInputStream(file))) {
            var readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) return null;
            var reader = readers.next();
            try {
                reader.setInput(in, true, true);
                if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS) return null;
                image = reader.read(0);
            } finally {
                reader.dispose();
            }
        }
        var flat = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        var canvas = flat.createGraphics();
        canvas.setColor(Color.WHITE);
        canvas.fillRect(0, 0, flat.getWidth(), flat.getHeight());
        canvas.drawImage(image, 0, 0, null);
        canvas.dispose();
        int left = flat.getWidth(), top = flat.getHeight(), right = -1, bottom = -1;
        for (int y = 0; y < flat.getHeight(); y++) for (int x = 0; x < flat.getWidth(); x++) {
            int rgb = flat.getRGB(x, y), light = ((rgb >> 16 & 255) * 3 + (rgb >> 8 & 255) * 6 + (rgb & 255)) / 10;
            if (light >= PAPER) { flat.setRGB(x, y, 0xFFFFFF); continue; }
            left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
        if (right < 0) return null;
        int width = right - left + 1, height = bottom - top + 1;
        double scale = Math.min(1, Math.min((WIDTH - 20.0) / width, (HEIGHT - 20.0) / height));
        int w = Math.max(1, (int) Math.round(width * scale)), h = Math.max(1, (int) Math.round(height * scale));
        var result = new BufferedImage(w + 20, h + 20, BufferedImage.TYPE_INT_RGB);
        canvas = result.createGraphics();
        canvas.setColor(Color.WHITE);
        canvas.fillRect(0, 0, result.getWidth(), result.getHeight());
        canvas.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        canvas.drawImage(shrink(flat.getSubimage(left, top, width, height), w, h), 10, 10, w, h, null);
        canvas.dispose();
        var out = new ByteArrayOutputStream();
        ImageIO.write(result, "png", out);
        return out.toByteArray();
    }

    /** Halves a big scan step by step, so thin strokes don't break up. */
    private static BufferedImage shrink(BufferedImage image, int w, int h) {
        while (image.getWidth() >= w * 2 && image.getHeight() >= h * 2) {
            var half = new BufferedImage(image.getWidth() / 2, image.getHeight() / 2, BufferedImage.TYPE_INT_RGB);
            var canvas = half.createGraphics();
            canvas.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            canvas.drawImage(image, 0, 0, half.getWidth(), half.getHeight(), null);
            canvas.dispose();
            image = half;
        }
        return image;
    }
}
