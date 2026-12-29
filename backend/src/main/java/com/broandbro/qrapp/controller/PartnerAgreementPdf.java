package com.broandbro.qrapp.controller;

import java.awt.Color;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** An agreement signed online, with a partner or an operator, as a document: who it is between, the terms, and both signatures. */
final class PartnerAgreementPdf implements AutoCloseable {
    /** One label and its value at the top. */
    record Fact(String label, String value) {}

    private static final float LEFT = 56, RIGHT = 539, TOP = 786, BOTTOM = 74, WIDTH = RIGHT - LEFT;
    private static final Color INK = new Color(0x23, 0x19, 0x1B), SOFT = new Color(0x6B, 0x5E, 0x61), WINE = new Color(0x4D, 0x0B, 0x1C), LINE = new Color(0xDD, 0xD3, 0xD0);
    private final PDDocument document = new PDDocument();
    private final PDType1Font plain = new PDType1Font(Standard14Fonts.FontName.HELVETICA), bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
    private PDPageContentStream content;
    private float y;
    private final String title, other;

    private PartnerAgreementPdf(String title, String other) { this.title = title; this.other = other; }

    static byte[] write(boolean signed, List<Fact> facts, String terms, PartnerAgreementSignatures.Party us, PartnerAgreementSignatures.Party them, List<String> record) {
        return write("Partner agreement", "For the partner", signed, facts, terms, us, them, record);
    }

    /** other: whose signature stands next to ours. */
    static byte[] write(String title, String other, boolean signed, List<Fact> facts, String terms, PartnerAgreementSignatures.Party us, PartnerAgreementSignatures.Party them, List<String> record) {
        try (var pdf = new PartnerAgreementPdf(title, other); var out = new ByteArrayOutputStream()) {
            pdf.head(signed);
            pdf.facts(facts);
            pdf.terms(terms);
            pdf.signatures(us, them, record);
            pdf.content.close();
            pdf.footers();
            pdf.document.getDocumentInformation().setTitle(title);
            pdf.document.getDocumentInformation().setAuthor("Bro & Bro");
            pdf.document.save(out);
            return out.toByteArray();
        } catch (IllegalArgumentException ex) {
            // Refuse a letter the font can't show, rather than change what the agreement says.
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "unsupported_pdf_character_use_latin_script");
        } catch (IOException ex) {
            throw new IllegalStateException("agreement_pdf_generation_failed", ex);
        }
    }

    private void page() throws IOException {
        if (content != null) content.close();
        var page = new PDPage(PDRectangle.A4);
        document.addPage(page);
        content = new PDPageContentStream(document, page);
        y = TOP;
    }

    private void head(boolean signed) throws IOException {
        page();
        content.setNonStrokingColor(WINE);
        content.addRect(0, 734, PDRectangle.A4.getWidth(), 108);
        content.fill();
        try (var logo = PartnerAgreementPdf.class.getResourceAsStream("/letterhead/logo-white.png")) {
            if (logo != null) {
                var picture = LosslessFactory.createFromImage(document, ImageIO.read(logo));
                float height = 48, width = height * picture.getWidth() / picture.getHeight();
                content.drawImage(picture, RIGHT - width, 764, width, height);
            }
        }
        line(bold, 23, LEFT, 788, Color.WHITE, title);
        line(plain, 11, LEFT, 768, new Color(0xF0, 0xC9, 0x7A), signed ? "Signed by both sides" : "For you to read. Not signed by you yet.");
        y = 706;
    }

    private void facts(List<Fact> facts) throws IOException {
        for (var fact : facts) {
            var lines = wrap(plain, 10.5f, WIDTH - 118, fact.value());
            room(lines.size() * 15 + 8);
            line(plain, 10.5f, LEFT, y, SOFT, fact.label());
            for (String text : lines) { line(plain, 10.5f, LEFT + 118, y, INK, text); y -= 15; }
            rule(y + 6);
            y -= 9;
        }
        y -= 14;
    }

    private void terms(String terms) throws IOException {
        room(60);
        line(bold, 15, LEFT, y, WINE, "Terms and conditions");
        y -= 26;
        for (String block : terms.split("\\n")) {
            String text = block.replace("\t", "    ").stripTrailing();
            if (text.isEmpty()) { y -= 7; continue; }
            boolean heading = text.matches("\\d{1,2}\\.\\s+\\S.{0,90}") && !text.endsWith(".");
            if (heading) {
                room(52); // Never leave a heading alone at the foot of a page.
                y -= 4;
                for (String part : wrap(bold, 11.5f, WIDTH, text)) { line(bold, 11.5f, LEFT, y, INK, part); y -= 17; }
                continue;
            }
            boolean point = text.startsWith("- ");
            float indent = point ? 14 : 0;
            boolean first = true;
            for (String part : wrap(plain, 10.5f, WIDTH - indent, point ? text.substring(2) : text)) {
                room(15);
                if (point && first) line(bold, 10.5f, LEFT + 2, y, WINE, "\u2022");
                line(plain, 10.5f, LEFT + indent, y, INK, part);
                y -= 15;
                first = false;
            }
        }
        y -= 20;
    }

    private void signatures(PartnerAgreementSignatures.Party us, PartnerAgreementSignatures.Party them, List<String> record) throws IOException {
        room(250 + record.size() * 13); // Both signatures stay together.
        line(bold, 15, LEFT, y, WINE, "Signatures");
        y -= 18;
        line(plain, 10.5f, LEFT, y, SOFT, "Both sides sign this agreement electronically.");
        float top = y - 26, half = (WIDTH - 28) / 2;
        y = Math.min(party(LEFT, half, top, "For Bro & Bro", us), party(LEFT + half + 28, half, top, other, them)) - 16;
        for (String text : record) for (String part : wrap(plain, 8.5f, WIDTH, text)) { line(plain, 8.5f, LEFT, y, SOFT, part); y -= 12; }
    }

    private float party(float x, float width, float top, String heading, PartnerAgreementSignatures.Party party) throws IOException {
        float at = top;
        line(plain, 10, x, at, SOFT, heading);
        at -= 16;
        // Two lines for both, so the two signature lines are level.
        var company = wrap(bold, 11, width, party.company());
        for (int i = 0; i < company.size(); i++) line(bold, 11, x, at - i * 14, INK, company.get(i));
        at -= Math.max(2, company.size()) * 14;
        if (party.picture() != null) {
            var picture = LosslessFactory.createFromImage(document, ImageIO.read(new ByteArrayInputStream(party.picture())));
            float scale = Math.min((width - 10) / picture.getWidth(), 62f / picture.getHeight());
            content.drawImage(picture, x, at - 58, picture.getWidth() * scale, picture.getHeight() * scale);
        }
        at -= 66;
        content.setStrokingColor(INK);
        content.setLineWidth(.7f);
        content.moveTo(x, at);
        content.lineTo(x + width, at);
        content.stroke();
        at -= 15;
        for (String text : wrap(bold, 11, width, party.name() == null ? "Not signed yet" : party.name())) { line(bold, 11, x, at, INK, text); at -= 14; }
        if (party.title() != null) for (String text : wrap(plain, 10.5f, width, party.title())) { line(plain, 10.5f, x, at, INK, text); at -= 14; }
        if (party.signedAt() != null) { line(plain, 9, x, at, SOFT, "Signed " + party.signedAt()); at -= 13; }
        return at;
    }

    private void footers() throws IOException {
        int count = document.getNumberOfPages();
        for (int i = 0; i < count; i++) {
            content = new PDPageContentStream(document, document.getPage(i), PDPageContentStream.AppendMode.APPEND, true, true);
            rule(56);
            line(plain, 9, LEFT, 40, SOFT, "Bro & Bro Hospitality LLP");
            String number = "Page " + (i + 1) + " of " + count;
            line(plain, 9, RIGHT - plain.getStringWidth(number) * 9 / 1000, 40, SOFT, number);
            content.close();
        }
    }

    private void room(float height) throws IOException { if (y - height < BOTTOM) page(); }

    private void rule(float at) throws IOException {
        content.setStrokingColor(LINE);
        content.setLineWidth(.6f);
        content.moveTo(LEFT, at);
        content.lineTo(RIGHT, at);
        content.stroke();
    }

    private void line(PDType1Font font, float size, float x, float at, Color color, String text) throws IOException {
        content.beginText();
        content.setNonStrokingColor(color);
        content.setFont(font, size);
        content.newLineAtOffset(x, at);
        content.showText(text);
        content.endText();
    }

    private static List<String> wrap(PDType1Font font, float size, float width, String value) throws IOException {
        var lines = new ArrayList<String>();
        String rest = value;
        while (font.getStringWidth(rest) * size / 1000 > width) {
            int end = rest.length();
            while (end > 1 && font.getStringWidth(rest.substring(0, end)) * size / 1000 > width) end--;
            int space = rest.lastIndexOf(' ', end);
            if (space > 0) end = space;
            lines.add(rest.substring(0, end));
            rest = rest.substring(end).stripLeading();
        }
        lines.add(rest);
        return lines;
    }

    @Override public void close() throws IOException { document.close(); }
}
