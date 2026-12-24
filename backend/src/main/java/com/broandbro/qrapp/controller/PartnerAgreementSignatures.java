package com.broandbro.qrapp.controller;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Reads signatures drawn in the browser and puts both sides' signatures on the last page of an agreement. */
final class PartnerAgreementSignatures {
    private static final String PREFIX = "data:image/png;base64,";
    private static final int MAX_BYTES = 200_000, MAX_WIDTH = 1600, MAX_HEIGHT = 800;

    private PartnerAgreementSignatures() {}

    /** One side of the signature page. A null picture leaves the line empty. */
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

    static byte[] addPage(byte[] agreement, String reference, Party us, Party them, List<String> record) {
        try (PDDocument document = Loader.loadPDF(agreement); var out = new ByteArrayOutputStream()) {
            var plain = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            var bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            var page = new PDPage(PDRectangle.A4);
            document.addPage(page);
            try (var content = new PDPageContentStream(document, page)) {
                float y = text(content, bold, 15, 46, 785, 500, "SIGNATURES");
                y = text(content, plain, 11, 46, y - 6, 500, "Both sides sign agreement " + reference + " electronically, including its terms and conditions.");
                float top = y - 24;
                float left = party(document, content, plain, bold, 46, top, "For Bro & Bro", us);
                float right = party(document, content, plain, bold, 306, top, "For the partner", them);
                y = Math.min(left, right) - 26;
                for (String line : record) y = text(content, plain, 9, 46, y, 500, line);
                text(content, plain, 9, 46, 45, 500, "Bro & Bro | Agreement document | Page " + document.getNumberOfPages());
            }
            document.save(out);
            return out.toByteArray();
        } catch (IllegalArgumentException ex) {
            throw bad("unsupported_pdf_character_use_latin_script");
        } catch (IOException ex) {
            throw new IllegalStateException("agreement_pdf_generation_failed", ex);
        }
    }

    private static float party(PDDocument document, PDPageContentStream content, PDType1Font plain, PDType1Font bold,
                               float x, float y, String heading, Party party) throws IOException {
        float at = text(content, bold, 11, x, y, 240, heading);
        at = text(content, plain, 11, x, at, 240, party.company()) - 4;
        if (party.picture() != null) {
            var picture = LosslessFactory.createFromImage(document, ImageIO.read(new ByteArrayInputStream(party.picture())));
            float scale = Math.min(200f / picture.getWidth(), 66f / picture.getHeight());
            content.drawImage(picture, x, at - 66, picture.getWidth() * scale, picture.getHeight() * scale);
        }
        at -= 74;
        content.moveTo(x, at);
        content.lineTo(x + 220, at);
        content.setLineWidth(.7f);
        content.stroke();
        at -= 15;
        at = text(content, bold, 11, x, at, 240, party.name() == null ? "Not signed yet" : party.name());
        if (party.title() != null) at = text(content, plain, 11, x, at, 240, party.title());
        return party.signedAt() == null ? at : text(content, plain, 9, x, at, 240, "Signed " + party.signedAt());
    }

    /** Draws wrapped text and returns where the next line goes. */
    private static float text(PDPageContentStream content, PDType1Font font, float size, float x, float y, float width, String value) throws IOException {
        List<String> lines = new ArrayList<>();
        String rest = value;
        while (font.getStringWidth(rest) * size / 1000 > width) {
            int end = rest.length();
            while (end > 1 && font.getStringWidth(rest.substring(0, end)) * size / 1000 > width) end--;
            int space = rest.lastIndexOf(' ', end - 1);
            if (space > 0) end = space;
            lines.add(rest.substring(0, end));
            rest = rest.substring(end).stripLeading();
        }
        lines.add(rest);
        for (String line : lines) {
            content.beginText();
            content.setFont(font, size);
            content.newLineAtOffset(x, y);
            content.showText(line);
            content.endText();
            y -= size + 4;
        }
        return y;
    }

    private static ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason); }
}
