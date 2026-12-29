package com.broandbro.qrapp.promotion.engine;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** What the customer has ordered so far. Cancelled orders and online orders that were never paid don't count. */
public record UserContext(
        Long id,
        int orderCount,
        LocalDateTime lastOrderAt,  // null if no orders yet
        BigDecimal completedSpend
) {}
