package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.OperatorAccess;
import com.broandbro.qrapp.service.UserService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * What is taken out of a dish's price, and what is left for whom.
 *
 * <p>Every price has our margin in it, a platform fee and a revenue share. It is one setting for every location.
 * Where another operator runs the food court (OPERATOR_MANAGED) its history keeps what applied when. Everywhere else (SELF_OPERATED) Bro &amp; Bro is
 * the operator: prices are worked out the same way, but nobody is paid out, so earnings count all of what is left as ours.
 * Menu prices include GST, so both fees are worked out on the price before GST, as settlements do.
 */
@RestController
public class ItemPricingController {
    static final String GATEWAY_FEE = "pricing_gateway_fee_percent", GATEWAY_TAX = "pricing_gateway_tax_percent",
            COMMISSION_TAX = "pricing_commission_tax_percent",
            PLATFORM_FEE = "pricing_platform_fee_percent", REVENUE_SHARE = "pricing_revenue_share_percent";
    /** Runs every food court that has no other operator. It is built in, so it can't be missing, renamed or removed. */
    static final String DEFAULT_OPERATOR = "Bro & Bro";
    private static final String OPERATOR_RUN = "OPERATOR_MANAGED";
    /** The most we take of one dish, as a % of its price before GST. */
    static final int MAX_SHARE = 60;
    private final JdbcTemplate db;
    private final UserService users;
    private final LocationAccessService access;
    private final OperatorAccess operators;

    public ItemPricingController(JdbcTemplate db, UserService users, LocationAccessService access, OperatorAccess operators) {
        this.db = db; this.users = users; this.access = access; this.operators = operators;
    }

    /** platformFee and revenueShare are our margin in the selling price. Left out when saving, they stay as they are. */
    public record Rates(BigDecimal gatewayFee, BigDecimal gatewayTax, BigDecimal commissionTax, BigDecimal platformFee, BigDecimal revenueShare) {}

    /** Under /menu, so that a location's managers, who edit prices, can read it too. */
    @GetMapping("/menu/item-pricing")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @Transactional(readOnly = true)
    public Map<String, Object> itemPricing(@RequestParam Long locationId, Authentication auth) {
        var user = users.findByPhone(auth.getName()).orElseThrow();
        access.requireLocationAccess(user, locationId);
        return operators.asksFirst(user) ? withoutPrices(db, locationId, operators.runByOperator(locationId)) : pricing(db, locationId);
    }

    /** What anyone but a super admin may know about each dish: the profit, and what an operator is paid. No price and none of our charges. */
    static Map<String, Object> withoutPrices(JdbcTemplate db, Long locationId, boolean runByOperator) {
        var items = db.queryForList("""
            SELECT id, target_profit_percent AS "targetProfitPercent", operator_credit AS "operatorCredit"
            FROM menu_item WHERE location_id = ? AND NOT is_deleted ORDER BY id
            """, locationId);
        return Map.of("operatorView", runByOperator, "items", items);
    }

    public static Map<String, Object> pricing(JdbcTemplate db, Long locationId) {
        var terms = new LinkedHashMap<String, Object>();
        var model = db.queryForList("""
            SELECT r.operating_model AS "operatingModel", o.legal_name AS "operatorName",
                   r.platform_commission AS "platformFee", r.space_commission AS "revenueShare"
            FROM location_operating_model_revision r LEFT JOIN food_court_operator o ON o.id = r.operator_id
            WHERE r.location_id = ? ORDER BY r.id DESC LIMIT 1
            """, locationId);
        Rates rates = rates(db);
        if (!model.isEmpty() && OPERATOR_RUN.equals(model.get(0).get("operatingModel"))) terms.putAll(model.get(0));
        else {
            // Every food court has an operator. Without another one it is Bro & Bro, priced with the same share.
            terms.put("operatingModel", "SELF_OPERATED");
            terms.put("operatorName", DEFAULT_OPERATOR);
            terms.put("platformFee", rates.platformFee());
            terms.put("revenueShare", rates.revenueShare());
        }
        terms.put("gatewayFee", rates.gatewayFee());
        terms.put("gatewayTax", rates.gatewayTax());
        terms.put("commissionTax", rates.commissionTax());
        // The same fallback that PricingService uses when an order is placed.
        BigDecimal defaultGst = db.queryForList("SELECT gst_rate FROM tax_profile WHERE code = 'GST_5_INTRA' AND active", BigDecimal.class)
                .stream().findFirst().orElse(BigDecimal.ZERO);
        terms.put("defaultGstRate", defaultGst);
        var items = db.queryForList("""
            SELECT m.id, m.target_profit_percent AS "targetProfitPercent", m.operator_credit AS "operatorCredit", m.bro_share_percent AS "sharePercent",
                   CASE WHEN t.active AND t.gst_rate > 0 THEN t.gst_rate ELSE CAST(? AS NUMERIC) END AS "gstRate"
            FROM menu_item m LEFT JOIN tax_profile t ON t.id = m.tax_profile_id
            WHERE m.location_id = ? AND NOT m.is_deleted ORDER BY m.id
            """, defaultGst, locationId);
        return Map.of("terms", terms, "items", items);
    }

    @GetMapping("/api/admin/item-pricing/rates")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public Rates readRates() { return rates(db); }

    @PutMapping("/api/admin/item-pricing/rates")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Rates saveRates(@RequestBody Rates request, Authentication auth) {
        validate(request);
        save(GATEWAY_FEE, request.gatewayFee());
        save(GATEWAY_TAX, request.gatewayTax());
        save(COMMISSION_TAX, request.commissionTax());
        if (request.platformFee() != null) {
            save(PLATFORM_FEE, request.platformFee());
            save(REVENUE_SHARE, request.revenueShare());
            // From now on at every vendor-operated location. Earlier orders keep the margin they were sold with.
            db.queryForList("SELECT id FROM locations ORDER BY id FOR UPDATE");
            db.update("""
                INSERT INTO location_operating_model_revision(location_id, operating_model, operator_id, platform_commission, space_commission, settlement_cycle, created_by)
                SELECT r.location_id, r.operating_model, r.operator_id, m.fee, m.share, r.settlement_cycle, ?
                FROM (SELECT DISTINCT ON (location_id) * FROM location_operating_model_revision ORDER BY location_id, id DESC) r
                CROSS JOIN (SELECT CAST(? AS NUMERIC) AS fee, CAST(? AS NUMERIC) AS share) m
                WHERE r.operating_model = 'OPERATOR_MANAGED' AND (r.platform_commission <> m.fee OR r.space_commission <> m.share)
                """, auth.getName(), request.platformFee(), request.revenueShare());
        }
        return rates(db);
    }

    static void validate(Rates r) {
        if (r == null || !between(r.gatewayFee(), 20) || !between(r.gatewayTax(), 100) || !between(r.commissionTax(), 100)
            || (r.platformFee() == null) != (r.revenueShare() == null)
            || r.platformFee() != null && (!between(r.platformFee(), 100) || !between(r.revenueShare(), 100) || r.platformFee().add(r.revenueShare()).compareTo(BigDecimal.valueOf(100)) > 0))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_pricing_rates");
    }
    private static boolean between(BigDecimal n, int max) {
        return n != null && n.signum() >= 0 && n.compareTo(BigDecimal.valueOf(max)) <= 0 && n.stripTrailingZeros().scale() <= 2;
    }
    private void save(String key, BigDecimal value) {
        db.update("""
            INSERT INTO app_settings(key, value, updated_at) VALUES (?, ?, now())
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
            """, key, value.toPlainString());
    }
    public static Rates rates(JdbcTemplate db) {
        return new Rates(rate(db, GATEWAY_FEE, "1.99"), rate(db, GATEWAY_TAX, "18"), rate(db, COMMISSION_TAX, "0"),
                rate(db, PLATFORM_FEE, "7"), rate(db, REVENUE_SHARE, "10"));
    }
    private static BigDecimal rate(JdbcTemplate db, String key, String fallback) {
        return new BigDecimal(db.queryForList("SELECT value FROM app_settings WHERE key = ?", String.class, key)
                .stream().findFirst().orElse(fallback));
    }

    /** Revenue and profit from paid, finished orders. Management only: it covers every location. */
    @GetMapping("/api/admin/item-pricing/earnings")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional(readOnly = true)
    public Map<String, Object> earnings(@RequestParam LocalDate from, @RequestParam LocalDate to,
                                        @RequestParam(required = false) Long locationId) {
        if (to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > 366)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_period");
        return earnings(db, from, to, locationId);
    }

    // One row per order line. An order's money is shared over its lines by what each line cost the customer,
    // so discounts and extra charges are spread and the lines add up to the order. The rates are those agreed
    // when the order was placed. An order with no lines still counts, as one unnamed line.
    private static final String LINES = """
        WITH eligible AS (
          SELECT o.id, o.location_id, o.created_at::date AS day, r.operator_id, coalesce(r.operating_model, 'NOT_SET') AS model,
                 o.grand_total AS sales, o.tax AS gst,
                 coalesce(r.platform_commission, 0) AS usual_fee,
                 round((o.grand_total - o.tax) * coalesce(r.platform_commission, 0) / 100, 2) AS platform_fee,
                 round((o.grand_total - o.tax) * coalesce(r.space_commission, 0) / 100, 2) AS revenue_share,
                 CASE WHEN o.payment_method IN ('RAZORPAY', 'PHONEPE')
                      THEN coalesce(g.fee_including_tax, round(o.grand_total * ? / 100 * (1 + ? / 100), 2)) ELSE 0 END AS gateway,
                 (o.payment_method IN ('RAZORPAY', 'PHONEPE') AND g.order_id IS NULL) AS gateway_estimated
          FROM orders o
          LEFT JOIN operating_order_attribution a ON a.order_id = o.id
          LEFT JOIN location_operating_model_revision r ON r.id = a.revision_id AND r.location_id = o.location_id
          LEFT JOIN operator_gateway_reconciliation g ON g.order_id = o.id
          WHERE o.created_at >= ? AND o.created_at < ? AND (CAST(? AS BIGINT) IS NULL OR o.location_id = ?)
            AND %s
        ), charged AS (
          SELECT e.*, t.rate AS fee_tax, round((platform_fee + revenue_share) * t.rate / 100, 2) AS commission_tax,
                 (e.model = 'OPERATOR_MANAGED' AND EXISTS (SELECT 1 FROM operator_order_credit k WHERE k.order_id = e.id)) AS agreed FROM eligible e CROSS JOIN (SELECT CAST(? AS NUMERIC) AS rate) t
        ), parts AS (
          SELECT c.*, oi.item_id, coalesce(oi.quantity, 0) AS quantity,
                 coalesce(coalesce(oi.total_customer_price, oi.line_total) / nullif(sum(coalesce(oi.total_customer_price, oi.line_total)) OVER (PARTITION BY c.id), 0),
                          1.0 / count(*) OVER (PARTITION BY c.id)) AS part,
                 nullif(coalesce(oi.cost_price_snapshot, mi.estimated_cost), 0) AS unit_cost, mi.name AS item_name,
                 coalesce(mi.product_type = 'RETAIL_PRODUCT', false) AS packed, oi.total_tax AS line_tax,
                 coalesce(k.unit_amount, pc.unit_amount, 0) * coalesce(oi.quantity, 0) AS credit,
                 CASE WHEN c.model = 'OPERATOR_MANAGED' THEN k.bro_share_percent END AS own_share
          FROM charged c LEFT JOIN order_item oi ON oi.order_id = c.id LEFT JOIN menu_item mi ON mi.id = oi.item_id LEFT JOIN operator_item_credit k ON k.order_item_id = oi.id
          LEFT JOIN operator_product_credit pc ON pc.order_item_id = oi.id
        ), lines AS (
          -- A dish with a share of its own when it was sold uses that. The others share their order's fees. We sell our own products ourselves, so they carry no fee.
          SELECT p.*, CASE WHEN agreed AND packed THEN 0 WHEN own_share IS NULL THEN platform_fee * part ELSE (sales - gst) * part * least(own_share, usual_fee) / 100 END AS line_platform,
                 CASE WHEN agreed AND packed THEN 0 ELSE coalesce((sales - gst) * part * (own_share - least(own_share, usual_fee)) / 100, revenue_share * part) END AS line_revenue,
                 CASE WHEN agreed AND packed THEN 0 ELSE coalesce((sales - gst) * part * own_share / 100 * fee_tax / 100, commission_tax * part) END AS line_fee_tax
          FROM parts p
        )
        """;
    private static final String FINISHED = """
        (o.status IN ('COMPLETED', 'DELIVERED') AND upper(o.payment_status) = 'PAID' AND NOT o.pre_order
          AND o.grand_total IS NOT NULL AND o.tax IS NOT NULL AND o.tax >= 0 AND o.grand_total >= o.tax
          AND coalesce(o.refund_amount, 0) = 0 AND NOT EXISTS (SELECT 1 FROM order_refunds rf WHERE rf.order_id = o.id))""";
    private static final String SUMS = """
        round(sum(x.sales * x.part), 2) AS "sales", round(sum(x.gst * x.part), 2) AS "gst",
        round(sum(x.line_platform), 2) AS "platformFee", round(sum(x.line_revenue), 2) AS "revenueShare",
        round(sum(x.line_fee_tax), 2) AS "commissionTax", round(sum(x.gateway * x.part), 2) AS "gateway",
        round(coalesce(sum(x.sales * x.part) FILTER (WHERE x.packed), 0), 2) AS "packedSales",
        round(coalesce(sum(coalesce(x.line_tax, x.gst * x.part)) FILTER (WHERE x.packed), 0), 2) AS "packedGst",
        round(sum(x.quantity * coalesce(x.unit_cost, 0)), 2) AS "foodCost",
        -- Orders that pay the operator the approved cost and profit, whatever was left after our fees.
        round(coalesce(sum((x.sales - x.gst - x.gateway) * x.part - x.line_platform - x.line_revenue - x.line_fee_tax) FILTER (WHERE x.agreed), 0), 2) AS "agreedLeft",
        round(coalesce(sum(x.credit) FILTER (WHERE x.agreed), 0), 2) AS "agreedPaid",
        round(coalesce(sum(x.quantity * coalesce(x.unit_cost, 0)) FILTER (WHERE x.agreed AND x.packed), 0), 2) AS "ownProducts",
        sum(x.quantity) AS "quantity", count(DISTINCT x.id) AS "orders",
        coalesce(sum(x.quantity) FILTER (WHERE x.unit_cost IS NULL), 0) AS "quantityWithoutCost",
        coalesce(bool_or(x.gateway_estimated), false) AS "gatewayEstimated"
        """;

    static Map<String, Object> earnings(JdbcTemplate db, LocalDate from, LocalDate to, Long locationId) {
        Rates rates = rates(db);
        String lines = LINES.formatted(FINISHED);
        Object[] args = { rates.gatewayFee(), rates.gatewayTax(), from.atStartOfDay(), to.plusDays(1).atStartOfDay(),
                locationId, locationId, rates.commissionTax() };
        var locations = db.queryForList(lines + """
            SELECT l.id AS "locationId", l.name AS "locationName", x.model AS "operatingModel", op.legal_name AS "operatorName", %s
            FROM lines x JOIN locations l ON l.id = x.location_id LEFT JOIN food_court_operator op ON op.id = x.operator_id
            GROUP BY l.id, l.name, x.model, x.operator_id, op.legal_name ORDER BY sum(x.sales * x.part) DESC, l.name
            """.formatted(SUMS), args);
        var items = db.queryForList(lines + """
            SELECT x.item_id AS "itemId", coalesce(max(x.item_name), 'Other charges') AS "itemName",
                   l.id AS "locationId", l.name AS "locationName", x.model AS "operatingModel", %s
            FROM lines x JOIN locations l ON l.id = x.location_id
            GROUP BY x.item_id, l.id, l.name, x.model ORDER BY sum(x.sales * x.part) DESC, x.item_id LIMIT 200
            """.formatted(SUMS), args);
        var days = db.queryForList(lines + """
            SELECT to_char(x.day, 'YYYY-MM-DD') AS "day", x.model AS "operatingModel", %s
            FROM lines x GROUP BY x.day, x.model ORDER BY x.day, x.model
            """.formatted(SUMS), args);
        Integer leftOut = db.queryForObject("""
            SELECT count(*) FROM orders o WHERE o.created_at >= ? AND o.created_at < ?
              AND (CAST(? AS BIGINT) IS NULL OR o.location_id = ?) AND upper(o.payment_status) = 'PAID' AND %s IS NOT TRUE
            """.formatted(FINISHED), Integer.class, from.atStartOfDay(), to.plusDays(1).atStartOfDay(), locationId, locationId);
        var result = new LinkedHashMap<String, Object>();
        result.put("locations", split(locations));
        result.put("items", split(items));
        result.put("days", split(days));
        result.put("ordersLeftOut", leftOut);
        return result;
    }

    /** Adds who ends up with what. Vendor and Bro &amp; Bro profit are both after food cost where that party buys the food. */
    static List<Map<String, Object>> split(List<Map<String, Object>> rows) {
        var out = new ArrayList<Map<String, Object>>();
        for (var row : rows) {
            var r = new LinkedHashMap<>(row);
            // Orders placed before a location's type was chosen: who earned what is unknown, so it is not guessed.
            if ("NOT_SET".equals(r.get("operatingModel"))) { out.add(r); continue; }
            boolean vendor = "OPERATOR_MANAGED".equals(r.get("operatingModel"));
            BigDecimal fees = money(r, "platformFee").add(money(r, "revenueShare"));
            BigDecimal left = money(r, "sales").subtract(money(r, "gst")).subtract(money(r, "gateway"))
                    .subtract(fees).subtract(money(r, "commissionTax"));
            // Where a payout was approved the operator gets exactly that. What is left over, or missing, is ours, and so is the cost of our own products.
            BigDecimal agreedLeft = money(r, "agreedLeft"), agreedPaid = money(r, "agreedPaid"), ours = money(r, "ownProducts");
            r.remove("agreedLeft");
            if (vendor) {
                BigDecimal receives = left.subtract(agreedLeft).add(agreedPaid);
                r.put("vendorReceives", receives);
                r.put("vendorProfit", receives.subtract(money(r, "foodCost").subtract(ours)));
                r.put("broEarns", fees.add(agreedLeft).subtract(agreedPaid).subtract(ours));
            } else {
                r.put("vendorReceives", zero());
                r.put("vendorProfit", zero());
                r.put("broEarns", left.subtract(money(r, "foodCost")));
            }
            out.add(r);
        }
        return out;
    }
    private static BigDecimal zero() { return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP); }
    private static BigDecimal money(Map<String, Object> row, String key) {
        return row.get(key) == null ? zero() : (BigDecimal) row.get(key);
    }
}
