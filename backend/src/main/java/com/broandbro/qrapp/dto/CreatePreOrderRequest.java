package com.broandbro.qrapp.dto;

import com.broandbro.qrapp.enums.PaymentMethod;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

@Data
public class CreatePreOrderRequest {

    @NotBlank
    private String phone;

    private PaymentMethod paymentMethod;

    @NotNull(message = "locationId is required")
    private Long locationId;

    @NotEmpty
    @Valid
    private List<Item> items;

    /** The total the customer was shown, in rupees. The order is refused when it would cost more. */
    private java.math.BigDecimal expectedTotal;

    /** Optional promotion code to apply */
    private String promotionCode;

    /** Optional customer-visible note (e.g. "no onions") */
    @jakarta.validation.constraints.Size(max = 1000)
    private String customerNote;

    /**
     * The date/time for which this order is scheduled.
     * Must be in the future.
     */
    @NotNull(message = "scheduledAt is required for pre-orders")
    private LocalDateTime scheduledAt;

    @Data
    public static class Item {
        @NotNull
        private Long itemId;

        @Min(1)
        @jakarta.validation.constraints.Max(100)
        private int quantity = 1;
    }
}
