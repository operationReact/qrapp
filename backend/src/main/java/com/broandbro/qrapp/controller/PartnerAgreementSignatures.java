package com.broandbro.qrapp.controller;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import javax.imageio.ImageIO;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Reads signatures drawn in the browser. */
final class PartnerAgreementSignatures {
    private static final String PREFIX = "data:image/png;base64,";
    private static final int MAX_BYTES = 200_000, MAX_WIDTH = 1600, MAX_HEIGHT = 800;

    private PartnerAgreementSignatures() {}

    /** One side of the agreement. A null picture leaves the line empty. */
    record Party(String company, String name, String title, byte[] picture, String signedAt) {}

    /** Accepts only a small PNG with something drawn on it, and saves it again so nothing else in the file is kept. */
    static byte[] read(String dataUrl) {
        if (dataUrl == null || !dataUrl.startsWith(PREFIX) || dataUrl.length() > PREFIX.length() + MAX_BYTES * 4 / 3 + 4) throw bad("signature_required");
        try {
            byte[] bytes = Base64.getDecoder().decode(dataUrl.substring(PREFIX.length()));
            var reader = ImageIO.getImageReadersByFormatName("png").next();
            BufferedImage image;
            try (var in = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
                reader.setInput(in, true, true);
                // Checked from the header, before the picture takes up any memory.
                if (reader.getWidth(0) > MAX_WIDTH || reader.getHeight(0) > MAX_HEIGHT) throw bad("invalid_signature");
                image = reader.read(0);
            } finally {
                reader.dispose();
            }
            var flat = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
            var canvas = flat.createGraphics();
            canvas.setColor(Color.WHITE);
            canvas.fillRect(0, 0, flat.getWidth(), flat.getHeight());
            canvas.drawImage(image, 0, 0, null);
            canvas.dispose();
            int ink = 0;
            for (int y = 0; y < flat.getHeight(); y++) for (int x = 0; x < flat.getWidth(); x++) if ((flat.getRGB(x, y) & 0xFF) < 128) ink++;
            if (ink < 60) throw bad("signature_required");
            var out = new ByteArrayOutputStream();
            ImageIO.write(flat, "png", out);
            return out.toByteArray();
        } catch (IOException | RuntimeException ex) {
            if (ex instanceof ResponseStatusException refused) throw refused;
            throw bad("invalid_signature");
        }
    }

    static String dataUrl(byte[] png) { return png == null ? null : PREFIX + Base64.getEncoder().encodeToString(png); }

    private static ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason); }
}
