package com.broandbro.qrapp.dto;

import jakarta.validation.constraints.Min;
import lombok.Data;

@Data
public class ProductLocationSettingsRequest {
    private Boolean visible;
    @Min(0)
    private Long lowStockThreshold;
    /** The operator's part of our profit, only where an operator runs the food court. */
    @jakarta.validation.constraints.DecimalMin("0") @jakarta.validation.constraints.DecimalMax("100") @jakarta.validation.constraints.Digits(integer = 3, fraction = 2)
    private java.math.BigDecimal operatorSharePercent;
}
