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
    /** Name, category, cost, profit and stock on the first free rows, as someone would type them. */
    private static void items(XSSFSheet sheet) {
        Object[][] items = {{"Veg Biryani", "Main Course", 70, 50}, {"Chicken Burger", "Burgers", 60, 50}, {"Masala Chai", "Beverages", 10, 60}};
        for (int r = 0; r < items.length; r++) {
            var row = sheet.getRow(r + 3);
            row.getCell(0).setCellValue((String) items[r][0]); row.getCell(2).setCellValue((String) items[r][1]);
            row.getCell(5).setCellValue((Integer) items[r][2]); row.getCell(6).setCellValue((Integer) items[r][3]);
        }
        var burger = sheet.getRow(4);
        burger.getCell(8).setCellValue("SELF_PREPARED"); burger.getCell(9).setCellValue("LIMITED"); burger.getCell(10).setCellValue("NO"); burger.getCell(11).setCellValue(50); burger.getCell(12).setCellValue(10);
    }
    private static void is(String expected, BigDecimal actual) { assertEquals(0, new BigDecimal(expected).compareTo(actual), "was " + actual); }

    @Test void theTemplateAsksForCostAndProfitAndReadsBack() throws Exception {
        List<BulkMenuRowDto> rows = new BulkMenuRowValidator().validate(fill(sheet -> {
            for (var cell : sheet.getRow(1)) assertFalse(cell.getStringCellValue().toLowerCase().contains("price"), "No price column");
            items(sheet);
        }));
        assertEquals(3, rows.size(), "Neither the example nor a row with only the payout formula is an item");
        BulkMenuRowDto burger = rows.get(1);
        is("60", burger.getCost()); is("50", burger.getProfitPercent());
        assertEquals("SELF_PREPARED", burger.getFulfillmentType());
        assertEquals("LIMITED", burger.getInventoryMode());
        assertEquals("NO", burger.getIsHidden());
        assertEquals(50L, burger.getInitialQuantity());
        assertEquals(10L, burger.getLowStockThreshold());
        assertTrue(rows.stream().noneMatch(BulkMenuRowDto::hasErrors), "They are valid");
    }

    @Test void amountsAreReadHoweverTheyWereTyped() throws Exception {
        var rows = fill(sheet -> {
            items(sheet);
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
            items(sheet);
            sheet.getRow(5).getCell(6).setCellValue(0.5);
            sheet.getRow(3).getCell(5).setCellValue("ask chef");
            sheet.getRow(4).getCell(6).setCellValue(1200);
        }));
        assertEquals("Cost to make", rows.get(0).getErrors().get(0).column());
        assertEquals("Profit you expect", rows.get(1).getErrors().get(0).column());
        assertEquals("Type 50 for 50%, not 0.5", rows.get(2).getErrors().get(0).message());
    }

    @Test void theOldSheetIsRefusedInsteadOfMisread() {
        var refused = assertThrows(ResponseStatusException.class, () -> fill(sheet -> sheet.getRow(1).getCell(5).setCellValue("Price (₹) *")));
        assertTrue(refused.getReason().contains("latest Excel template"));
    }

    @Test void everyRowWorksOutWhatTheOperatorReceives() throws Exception {
        assertTrue(fill(sheet -> {
            assertEquals("You receive (₹), after all deductions", sheet.getRow(1).getCell(7).getStringCellValue());
            for (int r = 3; r <= 102; r++) {
                assertEquals(BulkMenuUploadService.payoutFormula(r + 1), sheet.getRow(r).getCell(7).getCellFormula());
                assertEquals("", sheet.getRow(r).getCell(7).getStringCellValue());
            }
        }).isEmpty(), "An unfilled sheet has no items");
    }
    @Test void sheetsFromBeforeThePayoutColumnStillWork() throws Exception {
        var rows = fill(sheet -> {
            items(sheet);
            for (int r = 1; r <= 102; r++) for (int c = 7; c < 13; c++) {
                var to = sheet.getRow(r).getCell(c);
                if (to.getCellType() == org.apache.poi.ss.usermodel.CellType.FORMULA) to.removeFormula();
                var from = c < 12 ? sheet.getRow(r).getCell(c + 1) : null;
                if (from == null || from.getCellType() == org.apache.poi.ss.usermodel.CellType.BLANK) to.setBlank();
                else if (from.getCellType() == org.apache.poi.ss.usermodel.CellType.NUMERIC) to.setCellValue(from.getNumericCellValue());
                else to.setCellValue(from.getStringCellValue());
            }
        });
        assertEquals(3, rows.size());
        assertEquals("LIMITED", rows.get(1).getInventoryMode());
        assertEquals(50L, rows.get(1).getInitialQuantity());
        assertEquals(10L, rows.get(1).getLowStockThreshold());
    }
}
