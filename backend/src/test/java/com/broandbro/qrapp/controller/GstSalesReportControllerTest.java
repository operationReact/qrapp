package com.broandbro.qrapp.controller;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class GstSalesReportControllerTest {
    @Test void groupsRegistrationsAndPreservesUnknownTax(){
        var rows=List.<Map<String,Object>>of(
            Map.of("gstin","36ABCDE1234F1Z5","model","SELF_OPERATED","tax",new BigDecimal("5.00")),
            Map.of("gstin","36ABCDE1234F1Z5","model","OPERATOR_MANAGED","tax",new BigDecimal("5.00")),
            Map.of("gstin","36ABCDE1234F1Z5","model","SELF_OPERATED"),
            Map.of("gstin","29ABCDE1234F1Z5","model","SELF_OPERATED","tax",new BigDecimal("10.00")));
        var grouped=GstSalesReportController.groupTotals(rows,List.of("gstin","model"),List.of("tax"));
        assertEquals(3,grouped.size());
        assertEquals("Incomplete - review",grouped.get(0).get("tax"));
        assertEquals(new BigDecimal("5.00"),grouped.get(1).get("tax"));
        assertEquals(new BigDecimal("10.00"),grouped.get(2).get("tax"));
    }
    @Test void rejectsReversedAndOversizedPeriods(){
        var db=mock(JdbcTemplate.class);
        var controller=new GstSalesReportController(db);
        assertThrows(ResponseStatusException.class,()->controller.export(LocalDate.of(2026,12,2),LocalDate.of(2026,12,1)));
        assertThrows(ResponseStatusException.class,()->controller.export(LocalDate.of(2026,1,1),LocalDate.of(2026,5,1)));
        verifyNoInteractions(db);
    }
    @Test void exportsHistoricalTaxAndSeparatesManualInvoices() throws Exception {
        var from=LocalDate.of(2026,11,1);var to=LocalDate.of(2026,11,30);var end=to.plusDays(1);
        Map<String,Object> invoice=Map.of("invoice_number","BB-1","taxable_amount",new BigDecimal("100.00"),"cgst_amount",new BigDecimal("2.50"),"sgst_amount",new BigDecimal("2.50"),"igst_amount",BigDecimal.ZERO,"total_tax",new BigDecimal("5.00"),"grand_total",new BigDecimal("105.00"));
        var db=mock(JdbcTemplate.class);
        when(db.queryForList(anyString(),eq(from),eq(end))).thenAnswer(invocation->{
            String sql=invocation.getArgument(0);
            return sql.contains("i.supplier_gstin")?List.of(invoice):List.of();
        });
        var response=new GstSalesReportController(db).export(from,to);
        assertEquals(200,response.getStatusCode().value());
        assertNotNull(response.getBody());
        try(var wb=new XSSFWorkbook(new ByteArrayInputStream(response.getBody()))){
            assertEquals(12,wb.getNumberOfSheets());
            assertNotNull(wb.getSheet("GSTR8 TCS preparation"));
            assertNotNull(wb.getSheet("GSTR3B preparation"));
            assertNotNull(wb.getSheet("GSTR1 HSN preparation"));
            assertEquals(5.0,wb.getSheet("Invoice totals").getRow(1).getCell(6).getNumericCellValue());
            assertEquals("BB-1",wb.getSheet("Invoice register").getRow(1).getCell(0).getStringCellValue());
            assertNotNull(wb.getSheet("Refund review"));
            assertNotNull(wb.getSheet("Manual cancellation review"));
        }
    }
}
