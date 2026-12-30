package com.broandbro.qrapp.exclusive;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.CellRangeAddressList;
import org.apache.poi.xssf.usermodel.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** The Excel sheet for a whole exclusive menu. It shows the price and who gets what while it is being filled in; the server does its own sum. */
final class ExclusiveSheet {
    private ExclusiveSheet() {}
    static final int ROWS = 200, FIRST = 3, TYPED = 14;
    static final String[] HEADERS = {"Item name *", "Brand", "Pack size", "Category *", "Veg", "Supplier *", "Supplier's phone", "Cost we pay (₹) *", "Profit we want (%) *", "Operator's share of the profit (%)",
            "GST (%)", "HSN code", "Price printed on the pack (₹)", "Stock now", "Selling price (₹)", "Operator gets (₹)", "Bro & Bro keeps (₹)"};
    private static final String[] EXAMPLE = {"Example: Mango Pickle", "Amma's Kitchen", "250 g", "Pickles", "YES", "Sri Foods", "98765 43210", "80", "50", "20", "5", "2001", "", "24", "130", "8.76", "31.99"};
    private static final int[] WIDTHS = {30, 20, 13, 18, 8, 22, 17, 14, 14, 18, 9, 11, 17, 10, 15, 15, 17};
    private static final String MUST = "9A3412", FREE = "475569", AUTO = "14532D";

    static byte[] template(double gatewayFee, double gatewayTax) {
        try (XSSFWorkbook book = new XSSFWorkbook(); var out = new ByteArrayOutputStream()) {
            XSSFSheet sheet = book.createSheet("Exclusive menu");
            Row bands = sheet.createRow(0), names = sheet.createRow(1), example = sheet.createRow(2);
            bands.setHeightInPoints(52); names.setHeightInPoints(48); example.setHeightInPoints(24);
            CellStyle shown = style(book, "FEF3C7", "57534E", false, 11, HorizontalAlignment.LEFT, false);
            for (int c = 0; c < HEADERS.length; c++) {
                boolean auto = c >= TYPED, must = HEADERS[c].endsWith("*");
                CellStyle head = style(book, auto ? AUTO : must ? MUST : FREE, "FFFFFF", true, 11, HorizontalAlignment.CENTER, true);
                cell(names, c, HEADERS[c], head); cell(example, c, EXAMPLE[c], shown);
                cell(bands, c, c == 0 ? "Fill in the orange columns for each item. The grey ones are optional." : c == TYPED ? "These fill themselves" : "", style(book, auto ? AUTO : MUST, "FFFFFF", true, 13, HorizontalAlignment.CENTER, true));
                sheet.setColumnWidth(c, WIDTHS[c] * 256);
            }
            sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, TYPED - 1));
            sheet.addMergedRegion(new CellRangeAddress(0, 0, TYPED, HEADERS.length - 1));
            CellStyle words = style(book, "FFFFFF", "1C1C1C", false, 11, HorizontalAlignment.LEFT, false), numbers = style(book, "FFFFFF", "1C1C1C", false, 11, HorizontalAlignment.RIGHT, false), money = style(book, "DCFCE7", AUTO, true, 11, HorizontalAlignment.RIGHT, false);
            CellStyle text = style(book, "FFFFFF", "1C1C1C", false, 11, HorizontalAlignment.LEFT, false);
            text.setDataFormat(book.createDataFormat().getFormat("@")); // A phone or HSN keeps its digits.
            money.setDataFormat(book.createDataFormat().getFormat("\"₹\"#,##0.00"));
            for (int r = FIRST; r < FIRST + ROWS; r++) {
                Row row = sheet.createRow(r);
                for (int c = 0; c < HEADERS.length + 2; c++) {
                    Cell cell = row.createCell(c);
                    cell.setCellStyle(c >= TYPED ? money : c == 6 || c == 11 ? text : c >= 7 ? numbers : words);
                    if (c >= TYPED) { cell.setCellFormula(formula(c, r + 1, gatewayFee, gatewayTax)); cell.setCellValue(""); }
                }
            }
            sheet.setColumnHidden(HEADERS.length, true); sheet.setColumnHidden(HEADERS.length + 1, true);
            book.setForceFormulaRecalculation(true);
            list(sheet, 4, "YES,NO"); list(sheet, 10, "0,5,18,40");
            number(sheet, 7, "0.01", "100000", "What one costs us, in rupees. Numbers only.");
            number(sheet, 8, "0", "1000", "The profit we want, as a % of the cost. For 50%, type 50.");
            number(sheet, 9, "0", "100", "The operator's part of the profit, from 0 to 100. For 20%, type 20.");
            DataValidationHelper rules = sheet.getDataValidationHelper();
            DataValidation fixed = rules.createValidation(rules.createCustomConstraint("FALSE"), new CellRangeAddressList(FIRST, FIRST + ROWS - 1, TYPED, HEADERS.length - 1));
            fixed.setShowErrorBox(true); fixed.createErrorBox("This fills itself", "Change the cost, the profit or the share instead.");
            sheet.addValidationData(fixed);
            sheet.createFreezePane(1, 3);
            sheet.getPrintSetup().setLandscape(true); sheet.setFitToPage(true); sheet.getPrintSetup().setFitHeight((short) 0);
            book.write(out);
            return out.toByteArray();
        } catch (IOException e) { throw new IllegalStateException(e); }
    }

    /**
     * Two hidden columns hold the exact price that covers everything, for the profit wanted (R) and for no profit (S). The price is the
     * nearest one ending in 0, 5 or 9, not below S and not above the printed price, as in ExclusivePrice.suggest.
     */
    static String formula(int column, int r, double gatewayFee, double gatewayTax) {
        String cost = "H" + r, gst = "IF(ISNUMBER(K" + r + "),K" + r + "*IF(AND(K" + r + ">0,K" + r + "<1),100,1),5)", share = "J" + r + "*IF(AND(J" + r + ">0,J" + r + "<1),100,1)", profit = "I" + r + "*IF(AND(I" + r + ">0,I" + r + "<1),100,1)";
        String gateway = BigDecimal.valueOf(gatewayFee).multiply(BigDecimal.valueOf(100 + gatewayTax)).divide(BigDecimal.valueOf(10000), 8, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
        String kept = "(1/(1+" + gst + "/100)-" + gateway + ")", known = "AND(ISNUMBER(" + cost + "),ISNUMBER(I" + r + "))", net = "ROUND(O" + r + "/(1+" + gst + "/100),2)";
        String value = switch (column) {
            case 14 -> { // What to add to the last digit for the nearest neat price, and for the next one up.
                String near = "CHOOSE(MOD(R" + r + ",10)+1,0,-1,-2,2,1,0,-1,2,1,0)", up = "CHOOSE(MOD(R" + r + ",10)+1,0,4,3,2,1,0,3,2,1,0)";
                yield "MIN(IF(ISNUMBER(M" + r + "),M" + r + ",9999999),IF(R" + r + "+" + near + "<S" + r + ",R" + r + "+" + up + ",R" + r + "+" + near + "))";
            }
            case 15 -> "IF(ISNUMBER(J" + r + "),ROUND(MAX(0," + net + "-" + cost + ")*" + share + "/100,2),\"\")";
            case 16 -> { // The charge and the GST on it are rounded one after the other, as the server does.
                String fee = "ROUND(O" + r + "*" + gatewayFee + "/100,2)";
                yield net + "-" + cost + "-" + fee + "-ROUND(" + fee + "*" + gatewayTax + "/100,2)-N(P" + r + ")";
            }
            case 17 -> "ROUNDUP(" + cost + "*(1+" + profit + "/100)/" + kept + "-0.02,0)";
            default -> "ROUNDUP(" + cost + "/" + kept + "-0.02,0)";
        };
        return "IF(" + known + "," + value + ",\"\")";
    }

    record Line(int row, String name, String brand, String pack, String category, String veg, String supplier, String phone, String cost, String profit, String share, String gst, String hsn, String printed, String stock) {}

    static List<Line> read(byte[] file) {
        if (file == null || file.length == 0 || file.length > 5_000_000) throw bad("Choose an Excel file of up to 5 MB.");
        try (Workbook book = WorkbookFactory.create(new ByteArrayInputStream(file))) {
            Sheet sheet = book.getSheetAt(0);
            Row head = sheet.getRow(1);
            if (head == null || !text(head, 0).toLowerCase(Locale.ROOT).startsWith("item name") || !text(head, 7).toLowerCase(Locale.ROOT).startsWith("cost"))
                throw bad("This isn't the exclusive menu sheet. Get the sheet, fill it in, and choose that one.");
            var lines = new ArrayList<Line>();
            for (int r = FIRST; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null) continue;
                String[] v = new String[TYPED];
                boolean blank = true;
                for (int c = 0; c < TYPED; c++) { v[c] = text(row, c); blank &= v[c].isEmpty(); }
                if (blank) continue;
                if (lines.size() == 500) throw bad("Upload up to 500 items at a time.");
                lines.add(new Line(r + 1, v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11], v[12], v[13]));
            }
            return lines;
        } catch (IOException | org.apache.poi.EncryptedDocumentException | IllegalArgumentException | org.apache.poi.openxml4j.exceptions.OpenXML4JRuntimeException e) { throw bad("This file can't be read. Save it as .xlsx and choose it again."); }
    }

    /** What the cell means: Excel keeps "50%" as 0.5, and a phone number as a number. */
    private static String text(Row row, int column) {
        Cell cell = row.getCell(column);
        if (cell == null) return "";
        CellType type = cell.getCellType() == CellType.FORMULA ? cell.getCachedFormulaResultType() : cell.getCellType();
        if (type == CellType.NUMERIC) {
            BigDecimal number = BigDecimal.valueOf(cell.getNumericCellValue());
            String format = cell.getCellStyle() == null ? null : cell.getCellStyle().getDataFormatString();
            if (format != null && format.contains("%")) number = number.movePointRight(2);
            return number.setScale(4, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
        }
        return type == CellType.STRING ? cell.getStringCellValue().trim() : "";
    }

    private static void cell(Row row, int column, String value, CellStyle style) { Cell cell = row.createCell(column); cell.setCellValue(value); cell.setCellStyle(style); }
    private static CellStyle style(XSSFWorkbook book, String fill, String ink, boolean bold, int size, HorizontalAlignment align, boolean wrap) {
        XSSFCellStyle style = book.createCellStyle();
        XSSFFont font = book.createFont();
        font.setFontName("Arial"); font.setBold(bold); font.setFontHeightInPoints((short) size); font.setColor(color(ink));
        style.setFont(font); style.setAlignment(align); style.setVerticalAlignment(VerticalAlignment.CENTER); style.setWrapText(wrap);
        style.setFillForegroundColor(color(fill)); style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        for (var set : List.<java.util.function.Consumer<BorderStyle>>of(style::setBorderTop, style::setBorderBottom, style::setBorderLeft, style::setBorderRight)) set.accept(BorderStyle.THIN);
        for (var set : List.<java.util.function.Consumer<XSSFColor>>of(style::setTopBorderColor, style::setBottomBorderColor, style::setLeftBorderColor, style::setRightBorderColor)) set.accept(color("D1D5DB"));
        return style;
    }
    private static XSSFColor color(String hex) { return new XSSFColor(new byte[] {(byte) Integer.parseInt(hex.substring(0, 2), 16), (byte) Integer.parseInt(hex.substring(2, 4), 16), (byte) Integer.parseInt(hex.substring(4), 16)}, null); }
    private static void list(XSSFSheet sheet, int column, String values) {
        DataValidationHelper rules = sheet.getDataValidationHelper();
        DataValidation rule = rules.createValidation(rules.createExplicitListConstraint(values.split(",")), new CellRangeAddressList(FIRST, FIRST + ROWS - 1, column, column));
        rule.setShowErrorBox(true); rule.createErrorBox("Choose from the list", "Use one of: " + values.replace(",", ", "));
        sheet.addValidationData(rule);
    }
    private static void number(XSSFSheet sheet, int column, String from, String to, String help) {
        DataValidationHelper rules = sheet.getDataValidationHelper();
        DataValidation rule = rules.createValidation(rules.createDecimalConstraint(DataValidationConstraint.OperatorType.BETWEEN, from, to), new CellRangeAddressList(FIRST, FIRST + ROWS - 1, column, column));
        rule.setShowErrorBox(true); rule.createErrorBox("Check this number", help);
        rule.setShowPromptBox(true); rule.createPromptBox("", help);
        sheet.addValidationData(rule);
    }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
}
