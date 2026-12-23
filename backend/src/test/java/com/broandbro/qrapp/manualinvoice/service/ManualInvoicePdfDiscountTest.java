package com.broandbro.qrapp.manualinvoice.service;

import com.broandbro.qrapp.entity.InvoiceConfiguration;
import com.broandbro.qrapp.manualinvoice.entity.ManualInvoice;
import com.broandbro.qrapp.manualinvoice.entity.ManualInvoiceLineItem;
import com.broandbro.qrapp.manualinvoice.enums.ManualInvoiceStatus;
import com.broandbro.qrapp.storage.ImageStorageService;
import com.broandbro.qrapp.service.InvoiceConfigurationService;
import com.broandbro.qrapp.service.InvoicePdfRenderer;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ManualInvoicePdfDiscountTest {
    private final InvoiceConfigurationService configuration = mock(InvoiceConfigurationService.class);
    private final ManualInvoicePdfService service =
            new ManualInvoicePdfService(configuration, new InvoicePdfRenderer(mock(ImageStorageService.class)));

    private String text(String taxable, String tax, String discount, String total, boolean interState) throws Exception {
        when(configuration.findGlobal()).thenReturn(InvoiceConfiguration.builder().businessName("Bro & Bro").build());
        ManualInvoice invoice = ManualInvoice.builder().status(ManualInvoiceStatus.FINALIZED)
                .invoiceNumber("MI/26-27/000001").invoiceDate(LocalDate.of(2026, 12, 23)).customerName("Acme")
                .interState(interState).taxableAmount(new BigDecimal(taxable))
                .cgstAmount(new BigDecimal(interState ? "0.00" : tax))
                .sgstAmount(new BigDecimal(interState ? "0.00" : tax))
                .igstAmount(new BigDecimal(interState ? tax : "0.00"))
                .discountAmount(new BigDecimal(discount)).grandTotal(new BigDecimal(total)).build();
        invoice.replaceLineItems(List.of(ManualInvoiceLineItem.builder().description("Lunch").hsnSac("996331")
                .quantity(new BigDecimal("100")).unitPrice(new BigDecimal("50")).gstRate(new BigDecimal("5"))
                .taxableAmount(new BigDecimal("5000.00")).lineTotal(new BigDecimal("5250.00")).build()));
        try (PDDocument document = Loader.loadPDF(service.render(invoice))) {
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);
            return stripper.getText(document);
        }
    }

    @Test
    void discountComesOffBeforeGst() throws Exception {
        for (boolean interState : new boolean[]{false, true}) {
            String text = interState ? text("4500.00", "225.00", "500.00", "4725.00", true)
                    : text("4500.00", "112.50", "500.00", "4725.00", false);
            int items = text.indexOf("Item total"), discount = text.indexOf("INR -500.00");
            int taxable = text.indexOf("Taxable amount"), tax = text.indexOf(interState ? "IGST" : "CGST");
            assertTrue(items >= 0 && discount > items && taxable > discount && tax > taxable, text);
            assertTrue(text.contains("INR 50.00"), "unit rate stays the agreed price: " + text);
            assertTrue(text.lastIndexOf("INR 4725.00") > tax, text);
            assertTrue(text.indexOf("BUSINESS DETAILS") > text.lastIndexOf("INR 4725.00"), text);
        }
    }

    @Test
    void olderFinalizedInvoicesStillAddUpAsTheyWereIssued() throws Exception {
        String text = text("5000.00", "125.00", "150.00", "5100.00", false);
        assertTrue(text.indexOf("INR -150.00") > text.indexOf("SGST"), text);
        assertFalse(text.contains("Item total"), text);
    }

    @Test
    void noDiscountMeansNoLine() throws Exception {
        assertFalse(text("5000.00", "125.00", "0.00", "5250.00", false).contains("Discount"));
    }
}
