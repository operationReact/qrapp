package com.broandbro.qrapp.service.bulkupload;

import com.broandbro.qrapp.dto.bulkupload.BulkMenuRowDto;
import com.broandbro.qrapp.enums.FulfillmentType;
import com.broandbro.qrapp.enums.InventoryMode;
import com.broandbro.qrapp.enums.ProductType;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Validates each row independently and performs cross-row duplicate detection.
 * Existing items are identified by name+category — no skuCode needed.
 */
@Component
@Slf4j
public class BulkMenuRowValidator {

    private static final Set<String> VALID_BOOL = Set.of("true", "false", "yes", "no", "1", "0");

    private static final BigDecimal MAX_COST = BigDecimal.valueOf(100_000), MAX_PROFIT = BigDecimal.valueOf(1000);

    public List<BulkMenuRowDto> validate(List<BulkMenuRowDto> rows) {
        Set<String> seenNameCategory = new HashSet<>();

        for (BulkMenuRowDto row : rows) {
            validateRow(row);
            detectDuplicates(row, seenNameCategory);
        }

        long errorCount = rows.stream().filter(BulkMenuRowDto::hasErrors).count();
        log.info("[BulkUpload] Validation complete: {} rows, {} errors", rows.size(), errorCount);
        return rows;
    }

    private void validateRow(BulkMenuRowDto row) {
        if (isBlank(row.getName())) {
            row.addError("Item Name", "Item name is required");
        } else if (row.getName().length() > 200) {
            row.addError("Item Name", "Keep it under 200 letters");
        }

        if (isBlank(row.getCategoryName())) {
            row.addError("Category", "Category is required");
        } else if (row.getCategoryName().length() > 200) {
            row.addError("Category", "Keep it under 200 letters");
        }

        if (row.getCost() == null) {
            row.addError("Cost to make", "Enter what it costs to make, as a number");
        } else if (row.getCost().signum() <= 0 || row.getCost().compareTo(MAX_COST) > 0) {
            row.addError("Cost to make", "Must be more than 0 and up to 100000");
        }

        if (row.getProfitPercent() == null) {
            row.addError("Profit you expect", "Enter the profit you expect as a % of the cost, such as 50");
        } else if (row.getProfitPercent().signum() < 0 || row.getProfitPercent().compareTo(MAX_PROFIT) > 0) {
            row.addError("Profit you expect", "Must be from 0 to 1000%");
        } else if (row.getProfitPercent().signum() > 0 && row.getProfitPercent().compareTo(java.math.BigDecimal.ONE) < 0) {
            row.addError("Profit you expect", "Type 50 for 50%, not 0.5");
        }

        if (!isBlank(row.getIsVeg()) && !isValidBoolean(row.getIsVeg())) {
            row.addError("Is Veg", "Must be YES or NO");
        }

        if (!isBlank(row.getRecommended()) && !isValidBoolean(row.getRecommended())) {
            row.addError("Recommended", "Must be YES or NO");
        }

        if (!isBlank(row.getIsHidden()) && !isValidBoolean(row.getIsHidden())) {
            row.addError("Hide Item", "Must be YES or NO");
        }

        if (!isBlank(row.getFulfillmentType())) {
            try {
                FulfillmentType.valueOf(row.getFulfillmentType().toUpperCase());
            } catch (IllegalArgumentException e) {
                row.addError("Fulfillment Type",
                        "Invalid value '" + row.getFulfillmentType() + "'. Choose from: SELF_PREPARED, OUTSOURCED, HYBRID");
            }
        }

        InventoryMode invMode = InventoryMode.UNLIMITED;
        if (!isBlank(row.getInventoryMode())) {
            try {
                invMode = InventoryMode.valueOf(row.getInventoryMode().toUpperCase());
            } catch (IllegalArgumentException e) {
                row.addError("Inventory Mode",
                        "Invalid value '" + row.getInventoryMode() + "'. Choose from: UNLIMITED, LIMITED");
            }
        }

        if (invMode == InventoryMode.LIMITED) {
            if (row.getInitialQuantity() == null) {
                row.addError("Initial Stock Qty", "Required when Inventory Mode is LIMITED");
            } else if (row.getInitialQuantity() < 0) {
                row.addError("Initial Stock Qty", "Must be 0 or greater");
            }
        }

        if (row.getLowStockThreshold() != null && row.getLowStockThreshold() < 0) {
            row.addError("Low Stock Alert", "Must be 0 or greater");
        }

        if (!isBlank(row.getProductType()) && ProductType.RETAIL_PRODUCT.name().equalsIgnoreCase(row.getProductType().trim())) {
            row.addError("Product Type", "Packaged products are added in Admin > MRP Product, not in the menu upload");
        }
    }

    private void detectDuplicates(BulkMenuRowDto row, Set<String> seenNameCategory) {
        if (!isBlank(row.getName()) && !isBlank(row.getCategoryName())) {
            String key = row.getName().trim().toLowerCase() + "||" + row.getCategoryName().trim().toLowerCase();
            if (!seenNameCategory.add(key)) {
                row.addError("Item Name", "Duplicate row: same item name + category appears more than once in this file");
            }
        }
    }

    private boolean isBlank(String s) { return s == null || s.isBlank(); }
    private boolean isValidBoolean(String val) { return VALID_BOOL.contains(val.trim().toLowerCase()); }
}
