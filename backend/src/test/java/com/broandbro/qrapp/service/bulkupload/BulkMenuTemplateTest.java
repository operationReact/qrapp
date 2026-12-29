package com.broandbro.qrapp.service.bulkupload;

import static org.junit.jupiter.api.Assertions.*;

import com.broandbro.qrapp.dto.bulkupload.BulkMenuRowDto;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.util.List;
import java.util.function.Consumer;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

/** The sheet we hand out is the sheet we can read. */
class BulkMenuTemplateTest {
    private final ExcelBulkMenuParser parser = new ExcelBulkMenuParser();

    private byte[] template() throws Exception {
        return new BulkMenuUploadService(List.of(), null, null, null, null, null, null, null, null, null, null).generateTemplate();
    }
    private List<BulkMenuRowDto> fill(Consumer<XSSFSheet> change) throws Exception {
        try (var book = new XSSFWorkbook(new ByteArrayInputStream(template())); var out = new ByteArrayOutputStream()) {
            change.accept(book.getSheetAt(0));
            book.write(out);
            return parser.parse(new MockMultipartFile("file", "menu.xlsx", null, out.toByteArray()));
        }
    }
    private static void is(String expected, BigDecimal actual) { assertEquals(0, new BigDecimal(expected).compareTo(actual), "was " + actual); }

    @Test void theTemplateAsksForCostAndProfitAndReadsBack() throws Exception {
        List<BulkMenuRowDto> rows = new BulkMenuRowValidator().validate(fill(sheet -> {
            for (var cell : sheet.getRow(1)) assertFalse(cell.getStringCellValue().toLowerCase().contains("price"), "No price column");
        }));
        assertEquals(3, rows.size());
        BulkMenuRowDto burger = rows.get(1);
        is("60", burger.getCost()); is("50", burger.getProfitPercent());
        assertEquals("SELF_PREPARED", burger.getFulfillmentType());
        assertEquals("LIMITED", burger.getInventoryMode());
        assertEquals("NO", burger.getIsHidden());
        assertEquals(50L, burger.getInitialQuantity());
        assertEquals(10L, burger.getLowStockThreshold());
        assertTrue(rows.stream().noneMatch(BulkMenuRowDto::hasErrors), "The examples are valid");
    }

    @Test void amountsAreReadHoweverTheyWereTyped() throws Exception {
        var rows = fill(sheet -> {
            sheet.getRow(3).getCell(5).setCellValue("₹ 1,250.50");
            sheet.getRow(3).getCell(6).setCellValue("40%");
            var percent = sheet.getWorkbook().createCellStyle();
            percent.setDataFormat(sheet.getWorkbook().createDataFormat().getFormat("0%"));
            sheet.getRow(4).getCell(6).setCellValue(0.35);
            sheet.getRow(4).getCell(6).setCellStyle(percent);
            sheet.getRow(5).getCell(5).setCellFormula("12+8.333");
            sheet.getWorkbook().getCreationHelper().createFormulaEvaluator().evaluateFormulaCell(sheet.getRow(5).getCell(5));
        });
        is("1250.50", rows.get(0).getCost()); is("40", rows.get(0).getProfitPercent());
        is("35", rows.get(1).getProfitPercent());
        is("20.33", rows.get(2).getCost());
    }

    @Test void missingNumbersAreExplained() throws Exception {
        var rows = new BulkMenuRowValidator().validate(fill(sheet -> {
            sheet.getRow(3).getCell(5).setCellValue("ask chef");
            sheet.getRow(4).getCell(6).setCellValue(1200);
        }));
        assertEquals("Cost to make", rows.get(0).getErrors().get(0).column());
        assertEquals("Profit you expect", rows.get(1).getErrors().get(0).column());
    }

    @Test void theOldSheetIsRefusedInsteadOfMisread() {
        var refused = assertThrows(ResponseStatusException.class, () -> fill(sheet -> sheet.getRow(1).getCell(5).setCellValue("Price (₹) *")));
        assertTrue(refused.getReason().contains("latest Excel template"));
    }
}
