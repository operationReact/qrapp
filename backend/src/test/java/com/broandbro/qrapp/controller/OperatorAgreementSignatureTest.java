package com.broandbro.qrapp.controller;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

class OperatorAgreementSignatureTest {
    private static byte[] ink() throws Exception {
        var image = new BufferedImage(300, 100, BufferedImage.TYPE_INT_RGB);
        var canvas = image.createGraphics();
        canvas.setColor(Color.RED);
        canvas.fillRect(0, 0, 300, 100);
        canvas.dispose();
        var out = new ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    /** Wherever the text ends, the signature stands on the page and just above the line that names who signed. */
    @Test
    void signatureStaysWithItsLine() throws Exception {
        for (int clauses = 38; clauses < 52; clauses++) {
            String text = "Clause\n".repeat(clauses) + "EXECUTION\n\n\n\nCompany authorized signature: Fixture Director, Director, 2026-12-28\nOperator authorized signature: ____";
            try (var pdf = Loader.loadPDF(OperatorAgreementController.pdf(text, ink()))) {
                int found = 0;
                for (int page = 0; page < pdf.getNumberOfPages(); page++) {
                    var stripper = new PDFTextStripper();
                    stripper.setStartPage(page + 1);
                    stripper.setEndPage(page + 1);
                    var picture = new PDFRenderer(pdf).renderImage(page);
                    int red = 0;
                    for (int y = 0; y < picture.getHeight(); y++) for (int x = 0; x < picture.getWidth(); x++) if (new Color(picture.getRGB(x, y)).getRed() > 200 && new Color(picture.getRGB(x, y)).getGreen() < 60) red++;
                    boolean named = stripper.getText(pdf).contains("Company authorized signature: Fixture Director");
                    assertEquals(named, red > 3000, clauses + " clauses, page " + page);
                    if (named) found++;
                }
                assertEquals(1, found);
            }
        }
    }
}
