package com.broandbro.qrapp.dto;

import jakarta.validation.constraints.*;
import lombok.*;
import java.math.BigDecimal;

@Data
@NoArgsConstructor
public class ProductUpdateRequest {
    @Size(max = 120)
    private String variantIdentity = "DEFAULT";
    @NotBlank @Size(max = 200)
    private String name;
    @Size(max = 120)
    private String brand;
    @Size(max = 80)
    private String categoryName;
    @Size(max = 5000)
    private String description;
    @NotNull @DecimalMin("0.00")
    private BigDecimal mrp;
    @NotNull @DecimalMin("0.00")
    private BigDecimal costPrice;
    private Long taxProfileId;
    @Size(max = 20)
    private String hsnSac;
    private Boolean isVeg;
    private String imageUrl;
    private Boolean active = true;
    @NotNull
    private Long locationId;
    private Boolean visible = true;
    private Boolean available = true;
    @Min(0)
    private Long lowStockThreshold = 5L;
    @Min(0)
    private Long availableQuantity;
    /** The operator's part of our profit, only where an operator runs the food court. */
    @jakarta.validation.constraints.DecimalMin("0") @jakarta.validation.constraints.DecimalMax("100") @jakarta.validation.constraints.Digits(integer = 3, fraction = 2)
    private java.math.BigDecimal operatorSharePercent;
}
