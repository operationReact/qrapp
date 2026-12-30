package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.time.BusinessTime;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** Bro &amp; Bro's own products at an operator's food court, and what the operator gets from each one sold. */
@RestController
@RequestMapping("/api/admin/operator-extra-income")
@PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
public class OperatorExtraIncomeController {
    private final JdbcTemplate db;
    private final UserService users;
    private final LocationAccessService access;

    public OperatorExtraIncomeController(JdbcTemplate db, UserService users, LocationAccessService access) { this.db = db; this.users = users; this.access = access; }

    @GetMapping
    @Transactional(readOnly = true)
    public Map<String, Object> read(@RequestParam Long locationId, Authentication auth) {
        access.requireLocationAccess(users.findByPhone(auth.getName()).orElseThrow(), locationId);
        var month = BusinessTime.today().withDayOfMonth(1);
        List<Map<String, Object>> products = db.queryForList("""
            SELECT lp.id, p.name, p.brand, nullif(p.variant_identity, 'DEFAULT') AS "pack", p.image_url AS "imageUrl", lp.mrp AS "price", lp.operator_share_percent AS "sharePercent",
                   operator_product_share(lp.id) AS "amount", round(lp.mrp / (1 + coalesce(t.gst_rate, 5) / 100), 2) - lp.cost_price AS "profit",
                   (SELECT g.unit_amount FROM operator_product_share_log g WHERE g.location_product_id = lp.id ORDER BY g.id DESC OFFSET 1 LIMIT 1) AS "before",
                   (SELECT max(g.created_at) FROM operator_product_share_log g WHERE g.location_product_id = lp.id) AS "changedAt",
                   coalesce(e.sold, 0) AS "sold", coalesce(e.earned, 0) AS "earned"
            FROM location_product lp JOIN product_master p ON p.id = lp.product_id LEFT JOIN tax_profile t ON t.id = p.tax_profile_id
            LEFT JOIN (SELECT m.product_id, sum(oi.quantity) AS sold, sum(s.unit_amount * oi.quantity) AS earned
                       FROM operator_product_credit s JOIN order_item oi ON oi.id = s.order_item_id JOIN menu_item m ON m.id = oi.item_id
                       JOIN operating_order_commission_review r ON r.order_id = oi.order_id JOIN operator_order_credit c ON c.order_id = oi.order_id
                       WHERE r.location_id = ? AND r.eligible_sales IS NOT NULL AND r.created_at >= ?
                         AND r.operator_id = (SELECT operator_id FROM location_operating_model_revision WHERE location_id = r.location_id ORDER BY id DESC LIMIT 1)
                       GROUP BY m.product_id) e ON e.product_id = lp.product_id
            WHERE lp.location_id = ? AND ((lp.is_visible AND p.is_active) OR e.sold > 0) ORDER BY e.earned DESC NULLS LAST, p.name
            """, locationId, month.atStartOfDay(), locationId);
        return Map.of("products", products, "from", month.toString());
    }

    /**
     * What the operator is due for paid, finished orders, as their statements work it out: approved dishes at cost plus profit, and their
     * share of our products. An order with a dish that was never approved is an estimate, because its payment charge is only final on the statement.
     */
    @GetMapping("/earnings")
    @Transactional(readOnly = true)
    public Map<String, Object> earnings(@RequestParam Long locationId, @RequestParam LocalDate from, @RequestParam LocalDate to, Authentication auth) {
        access.requireLocationAccess(users.findByPhone(auth.getName()).orElseThrow(), locationId);
        if (to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > 366) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_period");
        var rates = ItemPricingController.rates(db);
        Object[] args = { rates.gatewayFee(), rates.gatewayTax(), locationId, from.atStartOfDay(), to.plusDays(1).atStartOfDay(), rates.commissionTax() };
        String due = """
            WITH paid AS (
              SELECT r.order_id, r.created_at::date AS day, c.amount AS agreed, r.eligible_sales + r.offer_discount AS sales,
                     round((r.eligible_sales + r.offer_discount) * r.platform_commission / 100, 2) + round((r.eligible_sales + r.offer_discount) * r.space_commission / 100, 2) AS fees,
                     CASE WHEN o.payment_method IN ('RAZORPAY', 'PHONEPE') THEN coalesce(g.fee_including_tax, round(o.grand_total * ? / 100 * (1 + ? / 100), 2)) ELSE 0 END AS gateway
              FROM operating_order_commission_review r JOIN orders o ON o.id = r.order_id LEFT JOIN operator_gateway_reconciliation g ON g.order_id = r.order_id
              LEFT JOIN LATERAL (SELECT amount FROM operator_order_credit x WHERE x.order_id = r.order_id) c ON true
              WHERE r.location_id = ? AND r.eligible_sales IS NOT NULL AND r.created_at >= ? AND r.created_at < ?
                AND r.operator_id = (SELECT operator_id FROM location_operating_model_revision WHERE location_id = r.location_id ORDER BY id DESC LIMIT 1)
            ), due AS (SELECT p.*, coalesce(p.agreed, p.sales - p.fees - round(p.fees * ? / 100, 2) - p.gateway) AS amount FROM paid p)
            """;
        var result = new HashMap<>(db.queryForMap(due + """
            , sold AS (
              SELECT coalesce(sum(c.unit_amount * oi.quantity), 0) AS own, coalesce(sum(c.unit_cost * oi.quantity), 0) AS cost,
                     coalesce(sum((c.unit_amount - c.unit_cost) * oi.quantity), 0) AS profit, coalesce(sum(oi.quantity) FILTER (WHERE c.order_item_id IS NOT NULL), 0) AS dishes,
                     coalesce(sum(s.unit_amount * oi.quantity), 0) AS share, coalesce(sum(oi.quantity) FILTER (WHERE s.order_item_id IS NOT NULL), 0) AS products
              FROM due d JOIN order_item oi ON oi.order_id = d.order_id
              LEFT JOIN operator_item_credit c ON c.order_item_id = oi.id LEFT JOIN operator_product_credit s ON s.order_item_id = oi.id
              WHERE d.agreed IS NOT NULL
            )
            SELECT count(d.order_id) AS "orders", coalesce(sum(d.amount), 0) AS "payout", max(sold.own) AS "dishAmount", max(sold.cost) AS "dishCost", max(sold.profit) AS "dishProfit",
                   max(sold.dishes) AS "dishesSold", max(sold.share) AS "productShare", max(sold.products) AS "productsSold",
                   count(*) FILTER (WHERE d.agreed IS NULL AND d.order_id IS NOT NULL) AS "otherOrders", coalesce(sum(d.amount) FILTER (WHERE d.agreed IS NULL), 0) AS "otherAmount"
            FROM sold LEFT JOIN due d ON true
            """, args));
        result.put("days", db.queryForList(due + "SELECT to_char(day, 'YYYY-MM-DD') AS \"day\", sum(amount) AS \"payout\" FROM due GROUP BY day ORDER BY day", args));
        return result;
    }
}
