package com.broandbro.qrapp.dto;

import jakarta.validation.constraints.Min;
import lombok.Data;

@Data
public class ProductLocationSettingsRequest {
    private Boolean visible;
    @Min(0)
    private Long lowStockThreshold;
}
