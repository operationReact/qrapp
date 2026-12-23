package com.broandbro.qrapp.manualinvoice.service;

import com.broandbro.qrapp.manualinvoice.dto.ManualInvoiceDtos.LineItemRequest;
import com.broandbro.qrapp.manualinvoice.entity.ManualInvoiceLineItem;
import com.broandbro.qrapp.manualinvoice.exception.ManualInvoiceException;
import com.broandbro.qrapp.service.TaxCalculationService;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ManualInvoiceCalculatorDiscountTest {
    private final ManualInvoiceCalculator calculator = new ManualInvoiceCalculator(new TaxCalculationService());

    private static LineItemRequest line(String quantity, String price, String gst) {
        return new LineItemRequest("Item", "996331", new BigDecimal(quantity), new BigDecimal(price), new BigDecimal(gst));
    }

    @Test
    void gstIsChargedOnWhatIsLeftAfterTheDiscount() {
        var totals = calculator.calculate(List.of(line("100", "50", "5")), false, new BigDecimal("500"));
        assertEquals(new BigDecimal("4500.00"), totals.taxableAmount());
        assertEquals(new BigDecimal("225.00"), totals.totalTax());
        assertEquals(new BigDecimal("4725.00"), totals.grandTotal());
        assertEquals(new BigDecimal("50.00"), totals.lineItems().get(0).getUnitPrice());
    }

    @Test
    void discountIsSharedAcrossGstRatesAndAddsUpExactly() {
        var mixed = calculator.calculate(List.of(line("1", "3000", "5"), line("1", "1000", "18")), true, new BigDecimal("400"));
        assertEquals(List.of(new BigDecimal("2700.00"), new BigDecimal("900.00")),
                mixed.lineItems().stream().map(ManualInvoiceLineItem::getTaxableAmount).toList());
        assertEquals(new BigDecimal("297.00"), mixed.totalTax());

        var thirds = calculator.calculate(List.of(line("1", "10", "5"), line("1", "10", "5"), line("1", "10", "5")), false, new BigDecimal("10"));
        assertEquals(new BigDecimal("20.00"), thirds.taxableAmount());
        var free = calculator.calculate(List.of(line("1", "10", "5"), line("1", "0.01", "5")), false, new BigDecimal("10.01"));
        assertEquals(0, free.grandTotal().signum());
        assertTrue(free.lineItems().stream().allMatch(item -> item.getTaxableAmount().signum() == 0));
    }

    @Test
    void discountCannotExceedTheItems() {
        assertThrows(ManualInvoiceException.class,
                () -> calculator.calculate(List.of(line("1", "10", "5")), false, new BigDecimal("10.01")));
    }
}
