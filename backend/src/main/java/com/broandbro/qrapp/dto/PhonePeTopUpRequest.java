package com.broandbro.qrapp.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class PhonePeTopUpRequest {
    @NotNull
    private Long amount; // in rupees; the minimum is enforced by WalletService
    @NotNull
    private Long locationId; // PhonePe is switched on per location
}
