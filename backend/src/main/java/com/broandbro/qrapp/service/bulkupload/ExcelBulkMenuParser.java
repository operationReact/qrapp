package com.broandbro.qrapp.service.bulkupload;

import com.broandbro.qrapp.dto.bulkupload.BulkMenuRowDto;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/**
 * Parses bulk menu upload Excel (.xlsx) files using Apache POI SXSSF streaming.
 */
@Component
@Slf4j
public class ExcelBulkMenuParser implements BulkMenuFileParser {

    /** "You receive" is worked out in the sheet for the operator to see. We never read it: the server does its own sum. */
    static final int PAYOUT = 7;

    @Override
    public boolean supports(String filename, String contentType) {
        if (filename != null) {
            String lower = filename.toLowerCase();
            if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return true;
        }
        return contentType != null && contentType.contains("spreadsheetml");
    }

    @Override
    public List<BulkMenuRowDto> parse(MultipartFile file) throws Exception {
        List<BulkMenuRowDto> rows = new ArrayList<>();

        try (InputStream is = file.getInputStream();
             Workbook workbook = WorkbookFactory.create(is)) {

            Sheet sheet = workbook.getSheetAt(0);
            requireCostAndProfitColumns(sheet.getRow(1));
            Iterator<Row> rowIter = sheet.iterator();

            // Template structure:
            //   Row 1 – what to fill in
            //   Row 2 – column header labels
            //   Row 3 – example
            //   Row 4+ – actual data rows
            // Sheets from before the payout column have everything after the profit one place to the left.
            String eighth = getString(sheet.getRow(1), PAYOUT);
            int after = eighth != null && eighth.toLowerCase().contains("you receive") ? PAYOUT + 1 : PAYOUT;
            int skipRows = 3;
            for (int s = 0; s < skipRows && rowIter.hasNext(); s++) rowIter.next();

            int rowNumber = 0;
            while (rowIter.hasNext()) {
                Row row = rowIter.next();
                // Skip completely blank rows
                if (isBlankRow(row, after > PAYOUT)) continue;
                rowNumber++;
                rows.add(mapRow(row, rowNumber, after));
            }
        }

        log.info("[BulkUpload] Excel parsed: {} data rows", rows.size());
        return rows;
    }

    /** The sheet used to ask for a selling price in the cost column. Read by position, it would shift every column after it. */
    private void requireCostAndProfitColumns(Row header) {
        String cost = header == null ? null : getString(header, 5), profit = header == null ? null : getString(header, 6);
        if (cost == null || profit == null || !cost.toLowerCase().contains("cost") || !profit.toLowerCase().contains("profit"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "This isn't the latest Excel template. Download the new one, which asks for the cost and profit of each item.");
    }

    /** The payout has a formula in every row, so on its own it isn't an item. */
    private boolean isBlankRow(Row row, boolean hasPayout) {
        if (row == null) return true;
        for (Cell cell : row) {
            if (hasPayout && cell.getColumnIndex() == PAYOUT) continue;
            if (cell != null && cell.getCellType() != CellType.BLANK) return false;
        }
        return true;
    }

    private BulkMenuRowDto mapRow(Row row, int rowNumber, int after) {
        BulkMenuRowDto dto = new BulkMenuRowDto();
        dto.setRowNumber(rowNumber);
        dto.setName(getString(row, 0));
        dto.setDescription(getString(row, 1));
        dto.setCategoryName(getString(row, 2));
        dto.setIsVeg(getString(row, 3));
        dto.setRecommended(getString(row, 4));
        dto.setCost(getAmount(row, 5));
        dto.setProfitPercent(getAmount(row, 6));
        dto.setFulfillmentType(getString(row, after));
        dto.setInventoryMode(getString(row, after + 1));
        dto.setIsHidden(getString(row, after + 2));
        dto.setInitialQuantity(getLong(row, after + 3));
        dto.setLowStockThreshold(getLong(row, after + 4));
        dto.setProductType(getString(row, after + 5));
        dto.setMrp(getBigDecimal(row, after + 6));
        dto.setPurchaseCost(getBigDecimal(row, after + 7));
        dto.setBarcode(getString(row, after + 8));
        dto.setTaxProfileId(getLong(row, after + 9));
        return dto;
    }

    private String getString(Row row, int col) {
        Cell cell = row.getCell(col, Row.MissingCellPolicy.RETURN_BLANK_AS_NULL);
        if (cell == null) return null;
        return switch (cell.getCellType()) {
            case STRING -> {
                String v = cell.getStringCellValue().trim();
                yield v.isEmpty() ? null : v;
            }
            case NUMERIC -> String.valueOf((long) cell.getNumericCellValue());
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            case FORMULA -> cell.getCachedFormulaResultType() == CellType.NUMERIC
                    ? String.valueOf((long) cell.getNumericCellValue())
                    : cell.getStringCellValue().trim();
            default -> null;
        };
    }

    /** A cost or a profit %, however it was typed: 50, ₹50, 50% or a formula. Excel keeps a typed "50%" as 0.5. */
    private BigDecimal getAmount(Row row, int col) {
        Cell cell = row.getCell(col, Row.MissingCellPolicy.RETURN_BLANK_AS_NULL);
        if (cell == null) return null;
        CellType type = cell.getCellType() == CellType.FORMULA ? cell.getCachedFormulaResultType() : cell.getCellType();
        try {
            BigDecimal value;
            if (type == CellType.NUMERIC) {
                value = BigDecimal.valueOf(cell.getNumericCellValue());
                String format = cell.getCellStyle().getDataFormatString();
                if (format != null && format.contains("%")) value = value.movePointRight(2);
            } else if (type == CellType.STRING) {
                value = new BigDecimal(cell.getStringCellValue().replaceAll("(?i)rs\\.?|[₹,%\\s]", ""));
            } else return null;
            return value.setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            return null; // the validator says what to fix
        }
    }

    private BigDecimal getBigDecimal(Row row, int col) {
        Cell cell = row.getCell(col, Row.MissingCellPolicy.RETURN_BLANK_AS_NULL);
        if (cell == null) return null;
        if (cell.getCellType() == CellType.NUMERIC) {
            return BigDecimal.valueOf(cell.getNumericCellValue());
        }
        if (cell.getCellType() == CellType.STRING) {
            try { return new BigDecimal(cell.getStringCellValue().trim()); } catch (Exception e) { return null; }
        }
        return null;
    }

    private Long getLong(Row row, int col) {
        Cell cell = row.getCell(col, Row.MissingCellPolicy.RETURN_BLANK_AS_NULL);
        if (cell == null) return null;
        if (cell.getCellType() == CellType.NUMERIC) return (long) cell.getNumericCellValue();
        if (cell.getCellType() == CellType.STRING) {
            try { return Long.parseLong(cell.getStringCellValue().trim()); } catch (Exception e) { return null; }
        }
        return null;
    }
}
