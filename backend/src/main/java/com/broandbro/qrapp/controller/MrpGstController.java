package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * GST and revenue share on packed (MRP) products.
 *
 * <p>One rule runs through all of it: whoever's name is on the supplier's bill owns the stock, claims the GST on
 * that bill and pays the GST on the sale. At a self-operated location that is always Bro &amp; Bro.
 */
@RestController
public class MrpGstController {
    static final String TCS = "mrp_tcs_percent";
    private static final String RATES = "('GST_0','GST_5_INTRA','GST_18_INTRA','GST_40_INTRA')";
    /** A product is ready when its GST rate was chosen and its HSN is known; until then it is billed at 5%. */
    private static final String MISSING = "(t.id IS NULL OR t.code NOT IN " + RATES + " OR coalesce(trim(p.hsn_sac), '') = '')";
    private final JdbcTemplate db;
    public MrpGstController(JdbcTemplate db) { this.db = db; }

    public record Terms(String mrpSeller, BigDecimal mrpCommission, Long expectedRevisionId) {}
    public record ProductGst(List<Long> productIds, Long taxProfileId, String hsnSac) {}
    public record OperatorGst(String gstin, String businessAddress) {}
    public record Tcs(BigDecimal tcsPercent) {}

    private static ResponseStatusException bad(String code) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, code); }
    private static ResponseStatusException conflict(String code) { return new ResponseStatusException(HttpStatus.CONFLICT, code); }

    static BigDecimal tcsPercent(JdbcTemplate db) {
        return new BigDecimal(db.queryForList("SELECT value FROM app_settings WHERE key = ?", String.class, TCS).stream().findFirst().orElse("0.5"));
    }

    /** Rates to choose from. Under /menu, so that a location's managers, who add products, can read it too. */
    @GetMapping("/menu/mrp-gst-rates")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    public List<Map<String, Object>> rates() {
        return db.queryForList("SELECT id, code, gst_rate AS \"rate\" FROM tax_profile WHERE code IN " + RATES + " AND active ORDER BY gst_rate");
    }

    @GetMapping("/api/admin/mrp-gst")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional(readOnly = true)
    public Map<String, Object> setup() {
        var result = new LinkedHashMap<String, Object>();
        result.put("locations", db.queryForList("""
            SELECT l.id, l.name, r.id AS "revisionId", r.operating_model AS "operatingModel", r.operator_id AS "operatorId",
                   o.legal_name AS "operatorName", o.gstin AS "operatorGstin", o.business_address AS "operatorAddress",
                   r.platform_commission AS "platformFee", r.space_commission AS "revenueShare",
                   r.mrp_seller AS "mrpSeller", r.mrp_commission AS "mrpCommission",
                   (SELECT count(*) FROM location_product lp JOIN product_master p ON p.id = lp.product_id WHERE lp.location_id = l.id AND p.is_active) AS "products"
            FROM locations l
            LEFT JOIN LATERAL (SELECT * FROM location_operating_model_revision WHERE location_id = l.id ORDER BY id DESC LIMIT 1) r ON true
            LEFT JOIN food_court_operator o ON o.id = r.operator_id
            WHERE l.is_active ORDER BY l.name, l.id
            """));
        result.put("products", db.queryForList("""
            SELECT p.id, p.name, p.brand, nullif(p.variant_identity, 'DEFAULT') AS "pack", p.image_url AS "imageUrl", p.hsn_sac AS "hsnSac",
                   p.tax_profile_id AS "taxProfileId", t.gst_rate AS "gstRate", %s AS "missing",
                   max(lp.mrp) AS "mrp", max(lp.category_name) AS "categoryName", string_agg(l.name, ', ' ORDER BY l.name) AS "locations"
            FROM product_master p LEFT JOIN tax_profile t ON t.id = p.tax_profile_id
            LEFT JOIN location_product lp ON lp.product_id = p.id LEFT JOIN locations l ON l.id = lp.location_id AND l.is_active
            WHERE p.is_active GROUP BY p.id, t.id ORDER BY %s DESC, p.name, p.id
            """.formatted(MISSING, MISSING)));
        var pricing = ItemPricingController.rates(db);
        result.put("rates", rates());
        result.put("tcsPercent", tcsPercent(db));
        result.put("commissionTax", pricing.commissionTax());
        result.put("gatewayFee", pricing.gatewayFee());
        result.put("gatewayTax", pricing.gatewayTax());
        result.put("companyGstin", companyGstin(db));
        return result;
    }

    public static String companyGstin(JdbcTemplate db) {
        return db.queryForList("SELECT gstin FROM invoice_configurations WHERE nullif(trim(gstin), '') IS NOT NULL ORDER BY id LIMIT 1", String.class)
                .stream().findFirst().map(g -> g.trim().toUpperCase(Locale.ROOT)).orElse(null);
    }

    /** Applies from the next order: every order keeps the terms it was placed under. */
    @PutMapping("/api/admin/mrp-gst/locations/{id}")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String, Object> saveTerms(@PathVariable Long id, @RequestBody Terms request, Authentication auth) {
        BigDecimal share = request.mrpCommission();
        if (request.mrpSeller() == null || !List.of("OPERATOR", "COMPANY").contains(request.mrpSeller()) || !percent(share)) throw bad("invalid_mrp_terms");
        if (db.queryForList("SELECT id FROM locations WHERE id = ? AND is_active FOR UPDATE", id).isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "location_not_found");
        var rows = db.queryForList("""
            SELECT r.id, r.operating_model, o.gstin FROM location_operating_model_revision r LEFT JOIN food_court_operator o ON o.id = r.operator_id
            WHERE r.location_id = ? ORDER BY r.id DESC LIMIT 1
            """, id);
        if (rows.isEmpty()) throw conflict("choose_operating_model_first");
        var current = rows.get(0);
        if (!Objects.equals(((Number) current.get("id")).longValue(), request.expectedRevisionId())) throw conflict("configuration_changed_refresh");
        if (!"OPERATOR_MANAGED".equals(current.get("operating_model"))) throw bad("self_operated_has_no_mrp_share");
        // Without a GST number the operator can't bill the GST on a sale, or claim it on the purchase.
        if ("OPERATOR".equals(request.mrpSeller()) && current.get("gstin") == null) throw conflict("operator_gstin_required");
        Long revision = db.queryForObject("""
            INSERT INTO location_operating_model_revision(location_id, operating_model, operator_id, platform_commission, space_commission,
              settlement_cycle, created_by, mrp_seller, mrp_commission)
            SELECT location_id, operating_model, operator_id, platform_commission, space_commission, settlement_cycle, ?, ?, ?
            FROM location_operating_model_revision WHERE id = ? RETURNING id
            """, Long.class, auth.getName(), request.mrpSeller(), share, current.get("id"));
        return Map.of("revisionId", revision);
    }

    @PutMapping("/api/admin/mrp-gst/operators/{id}")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String, Object> saveOperator(@PathVariable Long id, @RequestBody OperatorGst request) {
        String gstin = request.gstin() == null ? "" : request.gstin().replaceAll("\\s", "").toUpperCase(Locale.ROOT);
        String address = request.businessAddress() == null ? "" : request.businessAddress().trim();
        if (!gstin.matches("[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]")) throw bad("invalid_gstin");
        if (address.isEmpty() || address.length() > 1000) throw bad("operator_address_required");
        if (db.update("UPDATE food_court_operator SET gstin = ?, business_address = ? WHERE id = ?", gstin, address, id) != 1)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "operator_not_found");
        return Map.of("gstin", gstin);
    }

    @PutMapping("/api/admin/mrp-gst/tcs")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Tcs saveTcs(@RequestBody Tcs request) {
        if (request.tcsPercent() == null || !percent(request.tcsPercent()) || request.tcsPercent().compareTo(BigDecimal.TEN) > 0) throw bad("invalid_tcs");
        db.update("INSERT INTO app_settings(key, value, updated_at) VALUES (?, ?, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
                TCS, request.tcsPercent().toPlainString());
        return new Tcs(tcsPercent(db));
    }

    /** One rate for one or many products, at every location. Orders already placed keep the GST they were billed with. */
    @PutMapping("/api/admin/mrp-gst/products")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public Map<String, Object> saveProducts(@RequestBody ProductGst request) {
        String hsn = request.hsnSac() == null ? "" : request.hsnSac().replaceAll("\\s", "");
        if (request.productIds() == null || request.productIds().isEmpty() || request.productIds().size() > 500) throw bad("choose_products");
        if (!hsn.matches("[0-9]{4}([0-9]{2}){0,2}")) throw bad("invalid_hsn");
        if (request.taxProfileId() == null || db.queryForObject("SELECT count(*) FROM tax_profile WHERE id = ? AND active AND code IN " + RATES,
                Integer.class, request.taxProfileId()) != 1) throw bad("invalid_gst_rate");
        int saved = 0;
        for (Long id : request.productIds()) {
            int changed = db.update("UPDATE product_master SET tax_profile_id = ?, hsn_sac = ?, updated_at = now() WHERE id = ?", request.taxProfileId(), hsn, id);
            if (changed != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "product_not_found");
            db.update("UPDATE menu_item SET tax_profile_id = ?, hsn_sac = ? WHERE product_id = ? AND product_type = 'RETAIL_PRODUCT'", request.taxProfileId(), hsn, id);
            saved++;
        }
        return Map.of("saved", saved);
    }

    /** The month's figures for the CA: our own GST on packed products, and what belongs to each operator. */
    @GetMapping("/api/admin/mrp-gst/report")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional(readOnly = true)
    public Map<String, Object> report(@RequestParam LocalDate from, @RequestParam LocalDate to) {
        OperatorPortalController.validateDates(from, to);
        Object[] period = {from.atStartOfDay(), to.plusDays(1).atStartOfDay()};
        String own = """
            FROM operating_order_commission_review r JOIN locations l ON l.id = r.location_id
            WHERE r.eligible_sales IS NOT NULL AND r.mrp_sales + r.mrp_tax > 0 AND r.created_at >= ? AND r.created_at < ?
              AND (r.operating_model = 'SELF_OPERATED' OR r.mrp_seller = 'COMPANY')
            """;
        var result = new LinkedHashMap<String, Object>();
        result.put("ownLocations", db.queryForList("""
            SELECT l.id AS "locationId", l.name AS "locationName", r.operating_model AS "operatingModel", count(*) AS "orders",
                   sum(r.mrp_sales) AS "sales", sum(r.mrp_tax) AS "tax", sum(r.mrp_handling) AS "handling"
            """ + own + " GROUP BY l.id, l.name, r.operating_model ORDER BY sum(r.mrp_sales) DESC, l.name", period));
        result.put("ownRates", db.queryForList("""
            SELECT oi.gst_rate AS "rate", sum(oi.quantity) AS "quantity", sum(oi.total_customer_price - oi.total_tax) AS "sales", sum(oi.total_tax) AS "tax"
            FROM order_item oi JOIN menu_item mi ON mi.id = oi.item_id AND mi.product_type = 'RETAIL_PRODUCT'
            WHERE oi.total_customer_price IS NOT NULL AND oi.total_tax IS NOT NULL AND oi.order_id IN (SELECT r.order_id
            """ + own + ") GROUP BY oi.gst_rate ORDER BY oi.gst_rate DESC", period));
        result.put("bills", db.queryForList("""
            SELECT b.id, b.vendor_name AS "vendorName", b.bill_number AS "billNumber", b.bill_date AS "billDate", l.name AS "locationName",
                   b.total_amount AS "total", b.tax_amount AS "tax", b.gst_credit AS "gstCredit", (b.stocked_at IS NOT NULL) AS "stocked"
            FROM expense_bill b JOIN locations l ON l.id = b.location_id
            WHERE b.status = 'APPROVED' AND b.category = 'MRP_STOCK' AND b.operator_id IS NULL AND b.bill_date BETWEEN ? AND ?
            ORDER BY b.bill_date DESC, b.id DESC LIMIT 500
            """, from, to));
        BigDecimal credit = db.queryForObject("""
            SELECT coalesce(sum(tax_amount), 0) FROM expense_bill WHERE status = 'APPROVED' AND gst_credit AND operator_id IS NULL AND bill_date BETWEEN ? AND ?
            """, BigDecimal.class, from, to);
        BigDecimal rate = ItemPricingController.rates(db).commissionTax(), tcs = tcsPercent(db);
        var operators = db.queryForList("""
            SELECT o.id AS "operatorId", o.legal_name AS "operatorName", o.gstin, l.name AS "locationName", count(*) AS "orders",
                   sum(r.mrp_sales) AS "sales", sum(r.mrp_tax) AS "tax", sum(r.mrp_share) AS "share"
            FROM operating_order_commission_review r JOIN food_court_operator o ON o.id = r.operator_id JOIN locations l ON l.id = r.location_id
            WHERE r.eligible_sales IS NOT NULL AND r.mrp_seller = 'OPERATOR' AND r.mrp_sales + r.mrp_tax > 0 AND r.created_at >= ? AND r.created_at < ?
            GROUP BY o.id, o.legal_name, o.gstin, l.id, l.name ORDER BY o.legal_name, l.name
            """, period);
        for (var row : operators) {
            row.put("shareTax", OperatingModelController.percent((BigDecimal) row.get("share"), rate));
            row.put("tcs", OperatingModelController.percent((BigDecimal) row.get("sales"), tcs));
        }
        result.put("operators", operators);
        BigDecimal collected = db.queryForObject("SELECT coalesce(sum(r.mrp_tax), 0) " + own, BigDecimal.class, period);
        result.put("collected", collected);
        result.put("credit", credit);
        result.put("toPay", collected.subtract(credit));
        result.put("commissionTax", rate);
        result.put("tcsPercent", tcs);
        // Packed sales that no row above includes, so nothing goes missing quietly.
        result.put("notCounted", db.queryForMap("""
            SELECT count(*) FILTER (WHERE r.eligible_sales IS NOT NULL AND r.operating_model = 'OPERATOR_MANAGED' AND r.mrp_seller IS NULL) AS "termsNotSet",
                   count(*) FILTER (WHERE r.order_id IS NULL) AS "typeNotSet",
                   count(*) FILTER (WHERE r.order_id IS NOT NULL AND r.eligible_sales IS NULL) AS "unfinished"
            FROM orders o LEFT JOIN operating_order_commission_review r ON r.order_id = o.id
            WHERE upper(o.payment_status) = 'PAID' AND o.created_at >= ? AND o.created_at < ? AND EXISTS (
              SELECT 1 FROM order_item oi JOIN menu_item mi ON mi.id = oi.item_id WHERE oi.order_id = o.id AND mi.product_type = 'RETAIL_PRODUCT')
            """, period));
        return result;
    }

    private static boolean percent(BigDecimal n) {
        return n != null && n.signum() >= 0 && n.compareTo(BigDecimal.valueOf(100)) <= 0 && n.stripTrailingZeros().scale() <= 2;
    }
}
