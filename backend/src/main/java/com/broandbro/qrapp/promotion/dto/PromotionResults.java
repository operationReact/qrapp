package com.broandbro.qrapp.promotion.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/** What customers' orders did with the promotions. Orders that were cancelled or never paid are left out of every total. */
public record PromotionResults(
        int days,
        Orders orders,
        Customers customers,
        List<Hour> hours,
        List<Offer> offers,
        List<Reward> rewards,
        List<Use> uses) {

    /** The last {@code days} days: all orders, and the ones that used an offer. */
    public record Orders(long count, BigDecimal sales, long withOffer, BigDecimal offerSales, BigDecimal given) {}

    /** firstOrders is over the last {@code days} days. regulars have placed 5 orders or more, away has been gone 30 days or more. */
    public record Customers(long total, long firstOrders, long regulars, long away) {}

    public record Hour(int hour, long orders) {}

    /** One promotion since it began. */
    public record Offer(Long promotionId, long orders, long customers, BigDecimal sales, BigDecimal given, LocalDateTime lastUsedAt) {}

    /** A code a customer earned by reaching a spending level. */
    public record Reward(Long promotionId, Long userId, String customer, BigDecimal level, String code, LocalDateTime earnedAt,
                         BigDecimal completedSpend, String usedOnOrder, LocalDateTime usedAt, BigDecimal saved) {}

    public record Use(Long id, Long promotionId, String title, String code, String customer, String orderNumber, String location,
                      LocalDateTime placedAt, BigDecimal total, BigDecimal saved, String status) {}
}
