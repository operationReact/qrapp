package com.broandbro.qrapp.mrp;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.time.YearMonth;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class MrpAccountingTest {
    String buyer="36ABCDE1234F1Z5";
    String header=String.join(",",MrpAccountingService.HEADERS)+"\n";
    String row=buyer+",36PQRSX1234F1Z9,I1,2026-12-01,100,5,AVAILABLE\n";
    List<MrpAccountingService.Invoice> parse(String input){return MrpAccountingService.parse(input.getBytes(StandardCharsets.UTF_8),buyer,YearMonth.of(2026,12));}
    @Test void strictInvoiceFormatAndDuplicateProtection(){
        assertEquals(1,parse(header+row).size());
        assertThrows(ResponseStatusException.class,()->parse(header+row+row));
        assertThrows(ResponseStatusException.class,()->parse(header+row.replace(buyer,"36AAAAA1234F1Z1")));
        assertThrows(ResponseStatusException.class,()->parse(header+row.replace("2026-12-01","2027-01-01")));
        assertThrows(ResponseStatusException.class,()->parse(header+row.replace("AVAILABLE","INVALID")));
        assertThrows(ResponseStatusException.class,()->parse(header+row.replace("5,AVAILABLE","105,AVAILABLE")));
    }
    @Test void csvFormulaInjectionIsNeutralized(){
        String csv=new String(MrpAccountingService.csv(new String[]{"name","amount"},List.of(Map.of("name","=SUM(1,2)","amount",new java.math.BigDecimal("-9.50")))),StandardCharsets.UTF_8);
        assertTrue(csv.contains("'=SUM(1,2)"));assertTrue(csv.contains("\"-9.50\""));
        assertEquals(" 'ok",MrpAccountingService.safe(" 'ok"));
    }
    @Test void missingAndUnavailableAreNotApproved(){
        var invoices=parse(header+row);
        assertEquals("NO_LOCAL_RECEIPT",MrpAccountingService.match(invoices,List.of(),YearMonth.of(2026,12)).get(0).get("status"));
        var book=Map.<String,Object>of("id",1L,"supplierGstin","36PQRSX1234F1Z9","invoiceNumber","I1","invoiceDate","2026-12-01","bookTotal",new java.math.BigDecimal("100"),"bookTax",new java.math.BigDecimal("5"),"duplicate",false);
        assertEquals("AVAILABILITY_REVIEW",MrpAccountingService.match(parse(header+row.replace("AVAILABLE","NOT_AVAILABLE")),List.of(book),YearMonth.of(2026,12)).get(0).get("status"));
    }
}
