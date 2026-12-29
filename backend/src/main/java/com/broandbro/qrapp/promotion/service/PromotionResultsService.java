package com.broandbro.qrapp.promotion.service;

import com.broandbro.qrapp.promotion.dto.PromotionResults;
import com.broandbro.qrapp.time.BusinessTime;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class PromotionResultsService {
    static final int DAYS = 30;
    static final int REGULAR_ORDERS = 5;

    /** The same orders that count towards a customer's offers: see OrderRepository.countPlacedByUserId. */
    private static final String COUNTS = "o.status <> 'CANCELLED' AND (o.payment_status = 'PAID' OR o.payment_method IN ('PAY_AT_STALL', 'WALLET'))";
    private static final String HERE = "(:everywhere OR o.location_id IN (:locations))";
    private static final String CUSTOMER = "COALESCE(NULLIF(TRIM(u.name), ''), 'Customer ending ' || RIGHT(u.phone, 4), 'Customer')";

    private final NamedParameterJdbcTemplate db;

    @Transactional(readOnly = true)
    public PromotionResults results(Optional<List<Long>> scope) {
        List<Long> locations = scope.filter(ids -> !ids.isEmpty()).orElse(List.of(-1L));
        var in = new MapSqlParameterSource().addValue("everywhere", scope.isEmpty()).addValue("locations", locations)
                .addValue("since", BusinessTime.now().minusDays(DAYS)).addValue("regular", REGULAR_ORDERS);

        PromotionResults.Orders orders = db.queryForObject("""
                SELECT COUNT(*) AS orders, COALESCE(SUM(o.grand_total), 0) AS sales,
                       COUNT(p.given) AS with_offer, COALESCE(SUM(o.grand_total) FILTER (WHERE p.given IS NOT NULL), 0) AS offer_sales,
                       COALESCE(SUM(p.given), 0) AS given
                FROM orders o LEFT JOIN (SELECT order_id, SUM(discount_amount) AS given FROM promotion_usage GROUP BY order_id) p ON p.order_id = o.id
                WHERE o.created_at >= :since AND %s AND %s""".formatted(COUNTS, HERE), in,
                (r, n) -> new PromotionResults.Orders(r.getLong("orders"), r.getBigDecimal("sales"), r.getLong("with_offer"), r.getBigDecimal("offer_sales"), r.getBigDecimal("given")));

        // A first order is a customer's first anywhere, counted where it was placed.
        PromotionResults.Customers customers = db.queryForObject("""
                SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE c.first_here AND c.first_at >= :since) AS first_orders,
                       COUNT(*) FILTER (WHERE c.orders >= :regular) AS regulars, COUNT(*) FILTER (WHERE c.last_at < :since) AS away
                FROM (SELECT o.user_id, COUNT(*) AS orders, MIN(o.created_at) AS first_at, MAX(o.created_at) AS last_at,
                             NOT EXISTS (SELECT 1 FROM orders e WHERE e.user_id = o.user_id AND e.created_at < MIN(o.created_at)
                                         AND e.status <> 'CANCELLED' AND (e.payment_status = 'PAID' OR e.payment_method IN ('PAY_AT_STALL', 'WALLET'))) AS first_here
                      FROM orders o WHERE o.user_id IS NOT NULL AND %s AND %s GROUP BY o.user_id) c""".formatted(COUNTS, HERE), in,
                (r, n) -> new PromotionResults.Customers(r.getLong("total"), r.getLong("first_orders"), r.getLong("regulars"), r.getLong("away")));

        List<PromotionResults.Hour> hours = db.query("""
                SELECT CAST(EXTRACT(HOUR FROM o.created_at) AS INTEGER) AS hour, COUNT(*) AS orders
                FROM orders o WHERE o.created_at >= :since AND %s AND %s GROUP BY 1 ORDER BY 1""".formatted(COUNTS, HERE), in,
                (r, n) -> new PromotionResults.Hour(r.getInt("hour"), r.getLong("orders")));

        List<PromotionResults.Offer> offers = db.query("""
                SELECT pu.promotion_id, COUNT(*) AS orders, COUNT(DISTINCT pu.user_id) AS customers, COALESCE(SUM(o.grand_total), 0) AS sales,
                       COALESCE(SUM(pu.discount_amount), 0) AS given, MAX(o.created_at) AS last_at
                FROM promotion_usage pu JOIN orders o ON o.id = pu.order_id
                WHERE %s AND %s GROUP BY pu.promotion_id""".formatted(COUNTS, HERE), in,
                (r, n) -> new PromotionResults.Offer(r.getLong("promotion_id"), r.getLong("orders"), r.getLong("customers"), r.getBigDecimal("sales"), r.getBigDecimal("given"), time(r, "last_at")));

        // At one food court, only customers who have ordered there.
        List<PromotionResults.Reward> rewards = db.query("""
                SELECT p.id AS promotion_id, m.user_id, %s AS customer, m.milestone_amount, m.coupon_code, m.awarded_at,
                       (SELECT COALESCE(SUM(s.grand_total), 0) FROM orders s WHERE s.user_id = m.user_id AND s.status = 'COMPLETED') AS completed_spend,
                       used.order_number, used.created_at AS used_at, used.discount_amount
                FROM user_milestone m JOIN users u ON u.id = m.user_id LEFT JOIN promotion p ON p.code = m.coupon_code
                LEFT JOIN LATERAL (SELECT x.order_number, x.created_at, pu.discount_amount FROM promotion_usage pu JOIN orders x ON x.id = pu.order_id
                                   WHERE pu.promotion_id = p.id AND x.status <> 'CANCELLED' ORDER BY pu.id DESC LIMIT 1) used ON TRUE
                WHERE :everywhere OR EXISTS (SELECT 1 FROM orders o WHERE o.user_id = m.user_id AND o.location_id IN (:locations))
                ORDER BY m.awarded_at DESC, m.milestone_amount DESC LIMIT 500""".formatted(CUSTOMER), in,
                (r, n) -> new PromotionResults.Reward(r.getObject("promotion_id", Long.class), r.getLong("user_id"), r.getString("customer"), r.getBigDecimal("milestone_amount"),
                        r.getString("coupon_code"), time(r, "awarded_at"), r.getBigDecimal("completed_spend"), r.getString("order_number"), time(r, "used_at"), r.getBigDecimal("discount_amount")));

        List<PromotionResults.Use> uses = db.query("""
                SELECT pu.id, pu.promotion_id, p.title, p.code, %s AS customer, o.order_number, l.name AS location, o.created_at, o.grand_total, pu.discount_amount,
                       CASE WHEN o.status = 'CANCELLED' THEN 'CANCELLED' WHEN %s THEN 'COUNTED' ELSE 'UNPAID' END AS state
                FROM promotion_usage pu JOIN orders o ON o.id = pu.order_id JOIN promotion p ON p.id = pu.promotion_id
                JOIN users u ON u.id = pu.user_id LEFT JOIN locations l ON l.id = o.location_id
                WHERE %s ORDER BY o.created_at DESC, pu.id DESC LIMIT 200""".formatted(CUSTOMER, COUNTS, HERE), in,
                (r, n) -> new PromotionResults.Use(r.getLong("id"), r.getLong("promotion_id"), r.getString("title"), r.getString("code"), r.getString("customer"),
                        r.getString("order_number"), r.getString("location"), time(r, "created_at"), r.getBigDecimal("grand_total"), r.getBigDecimal("discount_amount"), r.getString("state")));

        return new PromotionResults(DAYS, orders, customers, hours, offers, rewards, uses);
    }

    private static LocalDateTime time(ResultSet row, String column) throws SQLException {
        return row.getObject(column, LocalDateTime.class);
    }
}
