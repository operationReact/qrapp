package com.broandbro.qrapp.expensebill;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/** An uploaded bill, identified by its content rather than by the name or type the browser sent. */
public record BillFile(String name, String contentType, byte[] bytes, String hash, int pages) {
    static final int MAX_BYTES = 8 * 1024 * 1024;
    static final int MAX_PAGES = 10;

    public static BillFile of(String originalName, byte[] bytes) {
        if (bytes == null || bytes.length == 0) throw rejected("bill_file_empty");
        if (bytes.length > MAX_BYTES) throw rejected("bill_file_too_large");
        String type = type(bytes);
        if (type == null) throw rejected("bill_file_type");
        int pages = 1;
        if ("application/pdf".equals(type)) {
            try (PDDocument pdf = Loader.loadPDF(bytes)) {
                if (pdf.isEncrypted()) throw rejected("bill_pdf_locked");
                pages = pdf.getNumberOfPages();
            } catch (org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException e) {
                throw rejected("bill_pdf_locked");
            } catch (IOException e) {
                throw rejected("bill_file_type");
            }
            if (pages < 1 || pages > MAX_PAGES) throw rejected("bill_pdf_pages");
        }
        String name = originalName == null ? "" : originalName.replaceAll("[\\p{Cntrl}\\\\/\"]", " ").trim();
        if (name.isEmpty()) name = "Bill";
        return new BillFile(name.length() > 160 ? name.substring(0, 160) : name, type, bytes, sha256(bytes), pages);
    }

    /** First page as a picture, so a PDF bill can be checked on a phone. */
    static byte[] preview(byte[] pdfBytes, int page) {
        try (PDDocument pdf = Loader.loadPDF(pdfBytes)) {
            if (page < 0 || page >= pdf.getNumberOfPages()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "page_not_found");
            var box = pdf.getPage(page).getCropBox();
            float scale = Math.min(3f, 1600f / Math.max(1f, Math.max(box.getWidth(), box.getHeight())));
            var image = new PDFRenderer(pdf).renderImage(page, scale, ImageType.RGB);
            var out = new ByteArrayOutputStream();
            if (!ImageIO.write(image, "png", out)) throw new IOException("no_writer");
            return out.toByteArray();
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "preview_unavailable");
        }
    }

    private static String type(byte[] b) {
        if (starts(b, 0xFF, 0xD8, 0xFF)) return "image/jpeg";
        if (starts(b, 0x89, 'P', 'N', 'G')) return "image/png";
        if (starts(b, 'R', 'I', 'F', 'F') && b.length > 12 && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        if (starts(b, '%', 'P', 'D', 'F')) return "application/pdf";
        return null;
    }
    private static boolean starts(byte[] b, int... magic) {
        if (b.length < magic.length) return false;
        for (int i = 0; i < magic.length; i++) if ((b[i] & 0xFF) != magic[i]) return false;
        return true;
    }
    private static ResponseStatusException rejected(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason); }
    private static String sha256(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
}
