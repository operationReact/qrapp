package com.broandbro.qrapp.dto;

import jakarta.validation.constraints.*;
import lombok.*;
import java.math.BigDecimal;

@Data
@NoArgsConstructor
public class ProductAssignmentRequest {
    @NotNull
    private Long locationId;
    @NotNull @DecimalMin("0.00")
    private BigDecimal mrp;
    @DecimalMin("0.00")
    private BigDecimal costPrice = BigDecimal.ZERO;
    @Size(max = 80)
    private String categoryName;
    private Boolean visible = true;
    private Boolean available = true;
    @Min(0)
    private Long lowStockThreshold = 5L;
    @Min(0)
    private Long initialStock = 0L;
    /** The operator's part of our profit, only where an operator runs the food court. */
    @jakarta.validation.constraints.DecimalMin("0") @jakarta.validation.constraints.DecimalMax("100") @jakarta.validation.constraints.Digits(integer = 3, fraction = 2)
    private java.math.BigDecimal operatorSharePercent;
}
