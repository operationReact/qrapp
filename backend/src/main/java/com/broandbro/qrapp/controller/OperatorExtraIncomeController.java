package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.time.BusinessTime;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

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
}
