package com.broandbro.qrapp.service.bulkupload;

import com.broandbro.qrapp.dto.bulkupload.*;
import com.broandbro.qrapp.dto.pricing.PriceSetRequest;
import com.broandbro.qrapp.entity.Category;
import com.broandbro.qrapp.entity.Inventory;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.enums.FulfillmentType;
import com.broandbro.qrapp.enums.InventoryMode;
import com.broandbro.qrapp.enums.ProductType;
import com.broandbro.qrapp.enums.InventoryAuditActionType;
import com.broandbro.qrapp.entity.InventoryAudit;
import com.broandbro.qrapp.repository.InventoryAuditRepository;
import com.broandbro.qrapp.repository.TaxProfileRepository;
import com.broandbro.qrapp.repository.CategoryRepository;
import com.broandbro.qrapp.repository.InventoryRepository;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.event.MenuItemCreatedEvent;
import com.broandbro.qrapp.service.ItemPrice;
import com.broandbro.qrapp.service.PricingService;
import com.broandbro.qrapp.controller.ItemPricingController;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddressList;
import org.apache.poi.xssf.usermodel.*;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

/**
 * Orchestrates the entire bulk menu upload workflow:
 * <ol>
 *   <li>Selects parser (CSV or Excel) based on file type.</li>
 *   <li>Parses and validates rows — returns preview without persisting.</li>
 *   <li>Commits validated rows to the database in batch.</li>
 *   <li>Generates a sample template as CSV bytes.</li>
 * </ol>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class BulkMenuUploadService {

    private final List<BulkMenuFileParser> parsers;
    private final BulkMenuRowValidator     validator;
    private final MenuRepository           menuRepository;
    private final CategoryRepository       categoryRepository;
    private final InventoryRepository      inventoryRepository;
    private final PricingService           pricingService;
    private final ApplicationEventPublisher eventPublisher;
    private final LocationRepository locationRepository;
    private final InventoryAuditRepository inventoryAuditRepository;
    private final TaxProfileRepository taxProfileRepository;
    private final JdbcTemplate db;

    /** Works out selling prices at one location, with each dish's own GST rate. */
    public final class Pricer {
        private final Long locationId;
        private final boolean operator;
        private final ItemPrice.Terms terms;
        private final BigDecimal defaultGst;
        private final Map<Long, BigDecimal> gstByItem = new HashMap<>();

        @SuppressWarnings("unchecked")
        private Pricer(Long locationId) {
            var pricing = ItemPricingController.pricing(db, locationId);
            var found = (Map<String, Object>) pricing.get("terms");
            this.locationId = locationId;
            this.terms = ItemPrice.Terms.from(found);
            this.operator = "OPERATOR_MANAGED".equals(found.get("operatingModel"));
            this.defaultGst = (BigDecimal) found.get("defaultGstRate");
            for (var item : (List<Map<String, Object>>) pricing.get("items"))
                gstByItem.put(((Number) item.get("id")).longValue(), (BigDecimal) item.get("gstRate"));
        }

        /** Does somebody other than Bro & Bro run this food court, and get paid for each dish? */
        public boolean operator() { return operator; }
        public BigDecimal gstRate(Long itemId) { return itemId == null ? defaultGst : gstByItem.getOrDefault(itemId, defaultGst); }

        /** The dish already on this menu under the same name and category, if there is one. */
        public Optional<MenuItem> onMenu(BulkMenuRowDto row) {
            return categoryRepository.findByLocationIdAndNameAndIsDeletedFalse(locationId, row.getCategoryName())
                    .flatMap(c -> menuRepository.findByNameIgnoreCaseAndCategoryIdAndLocationId(row.getName(), c.getId(), locationId));
        }

        /** What to keep for a dish: null when it is the usual share, so that it goes on following it. */
        public BigDecimal share(BigDecimal percent) {
            return percent == null || percent.compareTo(BigDecimal.valueOf(terms.platformFee()).add(BigDecimal.valueOf(terms.revenueShare()))) == 0 ? null : percent;
        }

        public BigDecimal price(BulkMenuRowDto row, Long itemId, BigDecimal share) {
            BigDecimal price = ItemPrice.selling(row.getCost(), row.getProfitPercent(), gstRate(itemId), terms.withShare(share));
            if (price == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "No price works for " + row.getName() + ": the charges at this location take all of it.");
            return price;
        }
    }

    public Pricer pricer(Long locationId) { return new Pricer(locationId); }

    /** The same as deleting it in the menu: customers no longer see it, and past orders keep it. */
    public void takeOffMenu(MenuItem item) {
        item.setIsDeleted(true);
        menuRepository.save(item);
    }

    public void putBackOnMenu(Long itemId, Long locationId) {
        menuRepository.findByIdAndLocationId(itemId, locationId).ifPresent(item -> {
            item.setIsDeleted(false);
            menuRepository.save(item);
        });
    }

    // =========================================================================
    // VALIDATE — parse + validate only, no DB writes
    // =========================================================================

    /** @param showPrices false for an operator, who only deals in cost and profit. */
    public BulkMenuPreviewResponse parseAndValidate(MultipartFile file, Long locationId, boolean showPrices) throws Exception {
        BulkMenuFileParser parser = resolveParser(file);
        List<BulkMenuRowDto> rows = parser.parse(file);
        validator.validate(rows);
        if (showPrices) {
            Pricer pricer = pricer(locationId);
            for (BulkMenuRowDto row : rows)
                if (!row.hasErrors()) {
                    var now = pricer.onMenu(row);
                    row.setPrice(pricer.price(row, now.map(MenuItem::getId).orElse(null), now.map(MenuItem::getBroSharePercent).orElse(null)));
                }
        }

        long validCount   = rows.stream().filter(r -> !r.hasErrors()).count();
        long invalidCount = rows.stream().filter(BulkMenuRowDto::hasErrors).count();

        log.info("[BulkUpload] Preview ready: total={} valid={} invalid={}",
                rows.size(), validCount, invalidCount);

        return BulkMenuPreviewResponse.builder()
                .totalRows(rows.size())
                .validRows((int) validCount)
                .invalidRows((int) invalidCount)
                .rows(rows)
                .build();
    }

    // =========================================================================
    // COMMIT — persist rows in batch, identify existing by name+category
    // =========================================================================

    /** Checks rows that came back from the browser again. Whatever it says about them is not trusted. */
    public void recheck(List<BulkMenuRowDto> rows) {
        for (BulkMenuRowDto row : rows) {
            row.setStatus("ROW_OK");
            row.setErrors(new ArrayList<>());
            row.setPrice(null);
        }
        validator.validate(rows);
    }

    @Transactional
    public BulkMenuUploadSummary commit(BulkMenuCommitRequest request) {
        return commit(request, Map.of(), Map.of());
    }

    /** @param chosenPrices selling prices set by hand, by row number. Every other price is worked out from the cost and profit.
     *  @param shares our share of an item, by row number. An item that isn't here keeps the share it has. */
    @Transactional
    public BulkMenuUploadSummary commit(BulkMenuCommitRequest request, Map<Integer, BigDecimal> chosenPrices, Map<Integer, BigDecimal> shares) {
        recheck(request.getRows());
        Pricer pricer = pricer(request.getLocationId());
        Location location = locationRepository.findById(request.getLocationId())
                .filter(l -> Boolean.TRUE.equals(l.getActive()))
                .orElseThrow(() -> new IllegalArgumentException("location_not_found_or_inactive"));
        String mode = request.getUploadMode() == null ? "INSERT_ONLY" : request.getUploadMode().toUpperCase();

        int inserted = 0, updated = 0, skipped = 0;
        List<RowValidationError> skippedErrors = new ArrayList<>();
        List<MenuItem>   toInsert         = new ArrayList<>();
        List<MenuItem>   toUpdate         = new ArrayList<>();
        Map<Integer, BulkMenuRowDto> insertRowByIndex  = new LinkedHashMap<>();
        Map<Long,    BulkMenuRowDto> updateRowByItemId = new LinkedHashMap<>();

        for (BulkMenuRowDto row : request.getRows()) {
            if (row.hasErrors()) {
                skipped++;
                skippedErrors.addAll(row.getErrors());
                continue;
            }

            Category category = resolveCategory(row, request.isAutoCreateCategories(), location);
            if (category == null) {
                skipped++;
                skippedErrors.add(new RowValidationError(row.getRowNumber(), "Category",
                        "Category '" + row.getCategoryName() + "' does not exist and auto-create is disabled"));
                continue;
            }

            // Identify existing item by name + category
            Optional<MenuItem> existing = menuRepository.findByNameIgnoreCaseAndCategoryIdAndLocationId(
                    row.getName(), category.getId(), location.getId());

            switch (mode) {
                case "INSERT_ONLY" -> {
                    if (existing.isPresent()) { skipped++; continue; }
                    MenuItem item = buildNewItem(row, category, location);
                    item.setBroSharePercent(pricer.share(shares.get(row.getRowNumber())));
                    item.agreeOperatorCredit(pricer.operator());
                    toInsert.add(item);
                    insertRowByIndex.put(toInsert.size() - 1, row);
                }
                case "UPDATE_ONLY" -> {
                    if (existing.isEmpty()) { skipped++; continue; }
                    applyUpdates(existing.get(), row, category);
                    existing.get().agreeOperatorCredit(pricer.operator());
                    toUpdate.add(existing.get());
                    updateRowByItemId.put(existing.get().getId(), row);
                }
                case "UPSERT" -> {
                    if (existing.isPresent()) {
                        applyUpdates(existing.get(), row, category);
                        if (shares.containsKey(row.getRowNumber())) existing.get().setBroSharePercent(pricer.share(shares.get(row.getRowNumber())));
                        existing.get().agreeOperatorCredit(pricer.operator());
                        toUpdate.add(existing.get());
                        updateRowByItemId.put(existing.get().getId(), row);
                    } else {
                        MenuItem item = buildNewItem(row, category, location);
                        item.setBroSharePercent(pricer.share(shares.get(row.getRowNumber())));
                        item.agreeOperatorCredit(pricer.operator());
                        toInsert.add(item);
                        insertRowByIndex.put(toInsert.size() - 1, row);
                    }
                }
                default -> throw new IllegalArgumentException("Unknown uploadMode: " + mode);
            }
        }

        if (!toInsert.isEmpty()) {
            List<MenuItem> saved = menuRepository.saveAll(toInsert);
            inserted = saved.size();
            for (int i = 0; i < saved.size(); i++) {
                BulkMenuRowDto row = insertRowByIndex.get(i);
                if (row != null) { setPrice(saved.get(i), row, pricer, chosenPrices); setInventory(saved.get(i), row); }
                // Trigger async AI image generation for newly inserted items
                MenuItem s = saved.get(i);
                String catName = s.getCategory() != null ? s.getCategory().getName() : null;
                eventPublisher.publishEvent(new MenuItemCreatedEvent(this, s.getId(), s.getName(), catName, s.getIsVeg()));
            }
        }
        if (!toUpdate.isEmpty()) {
            menuRepository.saveAll(toUpdate);
            updated = toUpdate.size();
            for (MenuItem item : toUpdate) {
                BulkMenuRowDto row = updateRowByItemId.get(item.getId());
                if (row != null) setPrice(item, row, pricer, chosenPrices);
            }
        }

        log.info("[BulkUpload] Commit complete: inserted={} updated={} skipped={} mode={}",
                inserted, updated, skipped, mode);

        return BulkMenuUploadSummary.builder()
                .totalRows(request.getRows().size())
                .insertedCount(inserted)
                .updatedCount(updated)
                .skippedCount(skipped)
                .failedCount(skippedErrors.size())
                .committedAt(Instant.now())
                .uploadMode(mode)
                .skippedErrors(skippedErrors)
                .build();
    }

    // =========================================================================
    // TEMPLATE GENERATOR — rich styled .xlsx
    // =========================================================================

    public byte[] generateTemplate() throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {

            buildDataSheet(wb);
            buildInstructionsSheet(wb);

            wb.write(out);
            return out.toByteArray();
        }
    }

    // ── Data sheet ──────────────────────────────────────────────────────────

    /** Rows 1-3 are the bands, the column names and an example. None of them is uploaded. Items start on row 4. */
    private void buildDataSheet(XSSFWorkbook wb) {
        XSSFSheet sheet = wb.createSheet("Menu Upload");
        wb.setActiveSheet(0);
        final int columns = 13, payout = ExcelBulkMenuParser.PAYOUT, firstRow = 3, lastRow = 102;
        String must = "C2410C", optional = "475569", stock = "6D28D9", receive = "14532D";

        Row bands = sheet.createRow(0);
        bands.setHeightInPoints(66);
        band(sheet, bands, 0, payout - 1, must, "Fill in the orange columns for each item. The grey ones are optional.");
        band(sheet, bands, payout, payout, receive, "Fills itself. Credited to you for each one sold, once Bro & Bro approves the item.");
        band(sheet, bands, payout + 1, columns - 1, stock, "Optional. Leave these empty if you're not sure.");

        String[] headers = {"Item Name *", "Description", "Category *", "Is Veg", "Recommended", "Cost to make (₹) *", "Profit you expect (%) *",
                "You receive (₹), after all deductions", "Fulfillment Type", "Inventory Mode", "Hide Item", "Initial Stock Qty", "Low Stock Alert"};
        String[] colors = {must, optional, must, optional, optional, must, must, receive, stock, stock, stock, stock, stock};
        String[] example = {"Example: Veg Biryani", "Rice with vegetables", "Main Course", "YES", "NO", "50", "50", "75 (50 + 25 profit)", "SELF_PREPARED", "UNLIMITED", "NO", "", ""};
        int[] widths = {30, 30, 20, 10, 15, 16, 18, 30, 19, 17, 12, 14, 14};
        Row names = sheet.createRow(1), sample = sheet.createRow(2);
        names.setHeightInPoints(34);
        sample.setHeightInPoints(24);
        CellStyle exampleStyle = cs(wb, hex("FEF3C7"), normalFont(wb, "57534E", 11), HorizontalAlignment.LEFT, VerticalAlignment.CENTER, false);
        for (int c = 0; c < columns; c++) {
            Cell name = names.createCell(c), shown = sample.createCell(c);
            name.setCellValue(headers[c]);
            name.setCellStyle(cs(wb, hex(colors[c]), boldFont(wb, "FFFFFF", 11), HorizontalAlignment.CENTER, VerticalAlignment.CENTER, true));
            shown.setCellValue(example[c]);
            shown.setCellStyle(exampleStyle);
            sheet.setColumnWidth(c, widths[c] * 256);
        }

        CellStyle words = cs(wb, hex("FFFFFF"), normalFont(wb, "1C1C1C", 11), HorizontalAlignment.LEFT, VerticalAlignment.CENTER, false);
        CellStyle numbers = cs(wb, hex("FFFFFF"), normalFont(wb, "1C1C1C", 11), HorizontalAlignment.RIGHT, VerticalAlignment.CENTER, false);
        CellStyle money = cs(wb, hex("DCFCE7"), boldFont(wb, receive, 12), HorizontalAlignment.RIGHT, VerticalAlignment.CENTER, false);
        money.setDataFormat(wb.createDataFormat().getFormat("\"₹\"#,##0.00"));
        for (int r = firstRow; r <= lastRow; r++) {
            Row row = sheet.createRow(r);
            row.setHeightInPoints(22);
            for (int c = 0; c < columns; c++) {
                Cell cell = row.createCell(c);
                cell.setCellStyle(c == payout ? money : c == 5 || c == 6 ? numbers : words);
                if (c == payout) {
                    cell.setCellFormula(payoutFormula(r + 1));
                    cell.setCellValue(""); // What shows until Excel works it out.
                }
            }
        }
        wb.setForceFormulaRecalculation(true);

        addDropdown(sheet, firstRow, lastRow, 3, "YES,NO");
        addDropdown(sheet, firstRow, lastRow, 4, "YES,NO");
        addNumberCheck(sheet, firstRow, lastRow, 5, "0.01", "100000", "Enter what the item costs to make, in rupees. Numbers only.");
        addNumberCheck(sheet, firstRow, lastRow, 6, "0", "1000", "Enter the profit you expect, as a % of the cost. For 50%, type 50.");
        addPayoutNote(sheet, firstRow, lastRow, payout);
        addDropdown(sheet, firstRow, lastRow, 8, "SELF_PREPARED,OUTSOURCED,HYBRID");
        addDropdown(sheet, firstRow, lastRow, 9, "UNLIMITED,LIMITED");
        addDropdown(sheet, firstRow, lastRow, 10, "YES,NO");

        sheet.createFreezePane(0, 3);
        sheet.getPrintSetup().setLandscape(true);
        sheet.getPrintSetup().setPaperSize(PrintSetup.A4_PAPERSIZE);
        sheet.setFitToPage(true);
        sheet.getPrintSetup().setFitHeight((short) 0);
    }

    /**
     * The same sum as MenuItem.agreeOperatorCredit: the cost and the profit on it. Excel turns a typed "50%" into 0.5,
     * so a cell shown as a percentage, or a profit under 1, counts as a share of 1.
     */
    static String payoutFormula(int row) {
        String cost = "F" + row, profit = "G" + row;
        String percent = "IF(OR(AND(" + profit + ">0," + profit + "<1),LEFT(IFERROR(CELL(\"format\"," + profit + "),\"\"),1)=\"P\"),100,1)";
        return "IF(AND(ISNUMBER(" + cost + "),ISNUMBER(" + profit + ")),ROUND(" + cost + "*(1+" + profit + "*" + percent + "/100),2),\"\")";
    }

    private void band(XSSFSheet sheet, Row row, int from, int to, String color, String words) {
        XSSFWorkbook wb = sheet.getWorkbook();
        CellStyle style = cs(wb, hex(color), boldFont(wb, "FFFFFF", 12), HorizontalAlignment.CENTER, VerticalAlignment.CENTER, true);
        for (int c = from; c <= to; c++) row.createCell(c).setCellStyle(style);
        row.getCell(from).setCellValue(words);
        if (to > from) sheet.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(0, 0, from, to));
    }

    /** Says what the amount is when its cell is tapped, and keeps anyone from typing over it. */
    private void addPayoutNote(XSSFSheet sheet, int firstRow, int lastRow, int col) {
        DataValidationHelper dvHelper = sheet.getDataValidationHelper();
        DataValidation validation = dvHelper.createValidation(dvHelper.createCustomConstraint("FALSE"), new CellRangeAddressList(firstRow, lastRow, col, col));
        validation.setShowPromptBox(true);
        validation.createPromptBox("What you receive", "Your cost plus your profit, after all deductions. Credited to you for each one sold, once Bro & Bro approves the item.");
        validation.setShowErrorBox(true);
        validation.setErrorStyle(DataValidation.ErrorStyle.STOP);
        validation.createErrorBox("This fills itself", "Change the cost or the profit instead.");
        sheet.addValidationData(validation);
    }

    // ── Instructions sheet ───────────────────────────────────────────────────

    private void buildInstructionsSheet(XSSFWorkbook wb) {
        XSSFSheet sheet = wb.createSheet("Instructions");

        XSSFColor headerBg  = hex("1A6B5A");
        XSSFFont boldWhite  = boldFont(wb, "FFFFFF", 13);
        XSSFFont boldDark   = boldFont(wb, "1C1C1C", 11);
        XSSFFont normalDark = normalFont(wb, "374151", 10);
        XSSFFont boldRed    = boldFont(wb, "DC2626", 10);
        XSSFFont boldPurple = boldFont(wb, "6D28D9", 10);

        // Title
        sheet.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(0, 0, 0, 4));
        Row r0 = sheet.createRow(0); r0.setHeightInPoints(36);
        Cell t = r0.createCell(0);
        t.setCellValue("📋  How to fill this template");
        t.setCellStyle(cs(wb, headerBg, boldWhite, HorizontalAlignment.CENTER, VerticalAlignment.CENTER, false));
        for (int c = 1; c <= 4; c++) r0.createCell(c).setCellStyle(cs(wb, headerBg, boldWhite, HorizontalAlignment.CENTER, VerticalAlignment.CENTER, false));

        String[][] rows = {
                {"",         ""},
                {"Column",   "Rules / Notes"},
                {"Item Name *",      "REQUIRED. Must be unique within the same category. Max 200 characters."},
                {"Description",      "Optional. Brief description shown on the menu."},
                {"Category *",       "REQUIRED. Must match an existing category name exactly, OR leave auto-create enabled to create new ones automatically."},
                {"Is Veg",           "YES = Vegetarian item  |  NO = Non-vegetarian. Defaults to NO if left blank."},
                {"Recommended",      "YES = shown in 'Recommended' section. Defaults to NO if left blank."},
                {"Cost to make (₹) *", "REQUIRED. What one item costs you to make, in rupees. Numbers only, e.g. 50 or 50.50"},
                {"Profit you expect (%) *", "REQUIRED. Your profit as a % of the cost. For example, a cost of 50 and a profit of 50% means you expect ₹25 profit on each item."},
                {"You receive (₹)",  "Nothing to fill in. It is your cost plus your profit: a cost of 50 and a profit of 50% give ₹75. This is after all deductions, and is credited to you for each one sold, once Bro & Bro approves the item."},
                {"Keep it realistic", "Give the real cost of one item and a reasonable profit. Menu prices must stay reasonable for customers, so Bro & Bro returns items that look too high."},
                {"Selling price",    "Nothing to fill in. Bro & Bro decides the selling price from your cost and profit."},
                {"Fulfillment Type", "SELF_PREPARED (default) = made in-house  |  OUTSOURCED = from vendor  |  HYBRID = both."},
                {"Inventory Mode",   "UNLIMITED (default) = no stock tracking  |  LIMITED = track stock quantity."},
                {"Hide Item",        "YES = item hidden from customers (useful for seasonal items). Defaults to NO."},
                {"Initial Stock Qty","Required only when Inventory Mode = LIMITED. Enter the starting stock count (e.g. 50)."},
                {"Low Stock Alert",  "Optional. When stock drops below this number, item is flagged as low stock. Default: 10."},
                {"",                 ""},
                {"⚠  Important",     "Do NOT modify the column headers in row 2 of the Menu Upload sheet."},
                {"⚠  Important",     "Do NOT delete the first 3 rows (notes, column names and example)."},
                {"⚠  Important",     "Items are matched by Name + Category. Uploading the same name in the same category will update the existing item (in UPSERT mode)."},
                {"✅  Tip",           "Row 3 is only an example. It is never uploaded, so you can leave it there."},
                {"✅  Tip",           "Use the dropdown cells — they already contain the allowed values. No need to type."},
                {"✅  Tip",           "You can add up to 100 items per file. For larger batches, split into multiple files."},
        };
        for (int i = 0; i < rows.length; i++) {
            Row row = sheet.createRow(i + 1);
            row.setHeightInPoints(20);
            if (rows[i][0].isEmpty()) continue;
            boolean isHeader = rows[i][0].equals("Column");
            Cell c0 = row.createCell(0);
            Cell c1 = row.createCell(1);
            c0.setCellValue(rows[i][0]);
            c1.setCellValue(rows[i][1]);
            if (isHeader) {
                c0.setCellStyle(cs(wb, hex("F97316"), boldWhite, HorizontalAlignment.LEFT, VerticalAlignment.CENTER, false));
                c1.setCellStyle(cs(wb, hex("F97316"), boldWhite, HorizontalAlignment.LEFT, VerticalAlignment.CENTER, false));
            } else if (rows[i][0].startsWith("⚠")) {
                c0.setCellStyle(cellStyle(wb, boldRed));
                c1.setCellStyle(cellStyle(wb, normalDark));
            } else if (rows[i][0].startsWith("✅")) {
                c0.setCellStyle(cellStyle(wb, boldPurple));
                c1.setCellStyle(cellStyle(wb, normalDark));
            } else {
                c0.setCellStyle(cellStyle(wb, boldDark));
                c1.setCellStyle(cellStyle(wb, normalDark));
            }
        }
        sheet.setColumnWidth(0, 24 * 256);
        sheet.setColumnWidth(1, 150 * 256);
    }

    // ── Style helpers ─────────────────────────────────────────────────────────

    private XSSFCellStyle cs(XSSFWorkbook wb, XSSFColor bg, XSSFFont font,
                              HorizontalAlignment hAlign, VerticalAlignment vAlign, boolean wrap) {
        XSSFCellStyle style = wb.createCellStyle();
        if (bg != null) {
            style.setFillForegroundColor(bg);
            style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        }
        if (font != null) style.setFont(font);
        style.setAlignment(hAlign);
        style.setVerticalAlignment(vAlign);
        style.setWrapText(wrap);
        // thin border
        style.setBorderBottom(BorderStyle.THIN);
        style.setBorderTop(BorderStyle.THIN);
        style.setBorderLeft(BorderStyle.THIN);
        style.setBorderRight(BorderStyle.THIN);
        XSSFColor borderColor = hex("D1D5DB");
        style.setBottomBorderColor(borderColor);
        style.setTopBorderColor(borderColor);
        style.setLeftBorderColor(borderColor);
        style.setRightBorderColor(borderColor);
        return style;
    }

    private XSSFCellStyle cellStyle(XSSFWorkbook wb, XSSFFont font) {
        XSSFCellStyle style = wb.createCellStyle();
        style.setFont(font);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        return style;
    }

    private XSSFFont boldFont(XSSFWorkbook wb, String hexColor, int size) {
        XSSFFont f = wb.createFont();
        f.setBold(true);
        f.setFontHeightInPoints((short) size);
        f.setColor(hex(hexColor));
        f.setFontName("Calibri");
        return f;
    }

    private XSSFFont normalFont(XSSFWorkbook wb, String hexColor, int size) {
        XSSFFont f = wb.createFont();
        f.setBold(false);
        f.setFontHeightInPoints((short) size);
        f.setColor(hex(hexColor));
        f.setFontName("Calibri");
        return f;
    }

    private XSSFColor hex(String hex) {
        byte[] rgb = new byte[]{
                (byte) Integer.parseInt(hex.substring(0, 2), 16),
                (byte) Integer.parseInt(hex.substring(2, 4), 16),
                (byte) Integer.parseInt(hex.substring(4, 6), 16)
        };
        return new XSSFColor(rgb, null);
    }

    private void addNumberCheck(XSSFSheet sheet, int firstRow, int lastRow, int col, String min, String max, String help) {
        DataValidationHelper dvHelper = sheet.getDataValidationHelper();
        DataValidation validation = dvHelper.createValidation(
                dvHelper.createDecimalConstraint(DataValidationConstraint.OperatorType.BETWEEN, min, max),
                new CellRangeAddressList(firstRow, lastRow, col, col));
        validation.setShowErrorBox(true);
        validation.setErrorStyle(DataValidation.ErrorStyle.STOP);
        validation.createErrorBox("Check this number", help);
        sheet.addValidationData(validation);
    }

    private void addDropdown(XSSFSheet sheet, int firstRow, int lastRow, int col, String options) {
        DataValidationHelper dvHelper = sheet.getDataValidationHelper();
        CellRangeAddressList addressList = new CellRangeAddressList(firstRow, lastRow, col, col);
        DataValidationConstraint constraint = dvHelper.createExplicitListConstraint(options.split(","));
        DataValidation validation = dvHelper.createValidation(constraint, addressList);
        validation.setShowErrorBox(true);
        validation.setErrorStyle(DataValidation.ErrorStyle.STOP);
        validation.createErrorBox("Invalid Value", "Please select a value from the dropdown list.");
        sheet.addValidationData(validation);
    }

    // =========================================================================
    // PRIVATE HELPERS
    // =========================================================================

    private BulkMenuFileParser resolveParser(MultipartFile file) {
        String filename    = file.getOriginalFilename();
        String contentType = file.getContentType();
        return parsers.stream()
                .filter(p -> p.supports(filename, contentType))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException(
                        "Unsupported file type. Please upload a .xlsx file."));
    }

    private Category resolveCategory(BulkMenuRowDto row, boolean autoCreate, Location location) {
        return categoryRepository.findByLocationIdAndNameAndIsDeletedFalse(location.getId(), row.getCategoryName())
                .orElseGet(() -> {
                    if (autoCreate) {
                        Category cat = new Category();
                        cat.setName(row.getCategoryName());
                        cat.setLocation(location);
                        return categoryRepository.save(cat);
                    }
                    return null;
                });
    }

    private MenuItem buildNewItem(BulkMenuRowDto row, Category category, Location location) {
        MenuItem item = new MenuItem();
        item.setName(row.getName().trim());
        item.setDescription(row.getDescription());
        item.setCategory(category);
        item.setLocation(location);
        item.setIsVeg(parseBoolean(row.getIsVeg(), false));
        item.setRecommended(parseBoolean(row.getRecommended(), false));
        item.setIsHidden(parseBoolean(row.getIsHidden(), false));
        item.setFulfillmentType(parseFulfillmentType(row.getFulfillmentType()));
        item.setInventoryMode(parseInventoryMode(row.getInventoryMode()));
        item.setProductType(parseProductType(row.getProductType()));
        item.setMrp(row.getMrp());
        item.setPurchaseCost(row.getPurchaseCost());
        item.setEstimatedCost(row.getCost());
        item.setTargetProfitPercent(row.getProfitPercent());
        item.setBarcode(row.getBarcode());
        if (row.getTaxProfileId() != null) {
            item.setTaxProfile(taxProfileRepository.findById(row.getTaxProfileId())
                    .orElseThrow(() -> new IllegalArgumentException("GST profile not found")));
        }
        if (item.getProductType() == ProductType.RETAIL_PRODUCT) item.setInventoryMode(InventoryMode.LIMITED);
        return item;
    }

    private void applyUpdates(MenuItem item, BulkMenuRowDto row, Category category) {
        if (row.getName() != null)           item.setName(row.getName().trim());
        if (row.getDescription() != null)     item.setDescription(row.getDescription());
        if (row.getIsVeg() != null)           item.setIsVeg(parseBoolean(row.getIsVeg(), Boolean.TRUE.equals(item.getIsVeg())));
        if (row.getRecommended() != null)     item.setRecommended(parseBoolean(row.getRecommended(), item.isRecommended()));
        if (row.getIsHidden() != null)        item.setIsHidden(parseBoolean(row.getIsHidden(), Boolean.TRUE.equals(item.getIsHidden())));
        if (row.getFulfillmentType() != null) item.setFulfillmentType(parseFulfillmentType(row.getFulfillmentType()));
        if (row.getInventoryMode() != null)   item.setInventoryMode(parseInventoryMode(row.getInventoryMode()));
        if (row.getProductType() != null)     item.setProductType(parseProductType(row.getProductType()));
        if (row.getMrp() != null)             item.setMrp(row.getMrp());
        if (row.getPurchaseCost() != null)    item.setPurchaseCost(row.getPurchaseCost());
        if (row.getBarcode() != null)         item.setBarcode(row.getBarcode());
        item.setEstimatedCost(row.getCost());
        item.setTargetProfitPercent(row.getProfitPercent());
        item.setCategory(category);
        item.setIsDeleted(false); // Uploading an item that is in the trash brings it back.
    }

    /** A failure here stops the whole upload: a dish must never go live without its price. */
    private void setPrice(MenuItem item, BulkMenuRowDto row, Pricer pricer, Map<Integer, BigDecimal> chosenPrices) {
        BigDecimal chosen = chosenPrices.get(row.getRowNumber());
        pricingService.setSellingPrice(new PriceSetRequest(item.getId(),
                chosen != null ? chosen : pricer.price(row, item.getId(), item.getBroSharePercent()), Instant.now(), "Bulk upload"));
    }

    private void setInventory(MenuItem item, BulkMenuRowDto row) {
        if (item.getInventoryMode() != InventoryMode.LIMITED) return;
        Inventory inv = Inventory.builder()
                .menuItem(item)
                .availableQuantity(row.getInitialQuantity() != null ? row.getInitialQuantity() : 0L)
                .lowStockThreshold(row.getLowStockThreshold() != null ? row.getLowStockThreshold() : 10L)
                .reservedQuantity(0L)
                .build();
        inventoryRepository.save(inv);
        if (row.getInitialQuantity() != null && row.getInitialQuantity() > 0) {
            inventoryAuditRepository.save(InventoryAudit.builder()
                    .menuItemId(item.getId()).actionType(InventoryAuditActionType.OPENING_STOCK)
                    .oldQuantity(0L).newQuantity(row.getInitialQuantity())
                    .reason("Bulk import opening stock").build());
        }
    }

    private boolean parseBoolean(String val, boolean defaultVal) {
        if (val == null) return defaultVal;
        return switch (val.trim().toLowerCase()) {
            case "true", "yes", "1" -> true;
            case "false", "no", "0" -> false;
            default -> defaultVal;
        };
    }

    private FulfillmentType parseFulfillmentType(String val) {
        if (val == null || val.isBlank()) return FulfillmentType.SELF_PREPARED;
        try { return FulfillmentType.valueOf(val.trim().toUpperCase()); }
        catch (Exception e) { return FulfillmentType.SELF_PREPARED; }
    }

    private InventoryMode parseInventoryMode(String val) {
        if (val == null || val.isBlank()) return InventoryMode.UNLIMITED;
        try { return InventoryMode.valueOf(val.trim().toUpperCase()); }
        catch (Exception e) { return InventoryMode.UNLIMITED; }
    }

    private ProductType parseProductType(String val) {
        if (val == null || val.isBlank()) return ProductType.PREPARED_FOOD;
        try { return ProductType.valueOf(val.trim().toUpperCase()); }
        catch (Exception e) { throw new IllegalArgumentException("Invalid product type: " + val); }
    }
}
