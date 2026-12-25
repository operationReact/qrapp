package com.broandbro.qrapp.dto;

import com.broandbro.qrapp.enums.OrderStatus;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/** An order the customer is waiting for right now, as the home screen shows it. */
public record LiveOrderResponse(
        Long id, String orderNumber, OrderStatus status, boolean paid, BigDecimal total,
        Long locationId, String locationName,
        LocalDateTime createdAt, LocalDateTime startedAt, LocalDateTime readyAt, LocalDateTime pickupAt,
        /* Seconds in the current status by our clock, so a wrong phone clock does not matter. */
        long secondsInStatus,
        List<Item> items) {

    /** {@code packed}: a sealed product from the shelf, nothing to cook. {@code ready}: the kitchen finished this one. */
    public record Item(String name, int quantity, String imageUrl, String category, boolean packed, boolean ready) {}
}
