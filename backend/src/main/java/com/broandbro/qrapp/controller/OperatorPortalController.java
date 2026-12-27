package com.broandbro.qrapp.controller;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/operator")
@PreAuthorize("hasAnyRole('OPERATOR_ADMIN','OPERATOR_STAFF')")
@Transactional(readOnly = true)
public class OperatorPortalController {
    private final JdbcTemplate jdbc;
    private final com.broandbro.qrapp.service.OrderService orderService;
    public OperatorPortalController(JdbcTemplate jdbc, com.broandbro.qrapp.service.OrderService orderService) {
        this.jdbc = jdbc; this.orderService = orderService;
    }

    private record Scope(Long operatorId, boolean finance) {}
    private Scope scope(Authentication auth) {
        var memberships = jdbc.query("""
            SELECT m.operator_id, u.role FROM food_court_operator_user m
            JOIN users u ON u.id = m.user_id
            WHERE u.phone = ? AND u.active = true AND m.active = true
              AND u.must_change_password = false AND u.role IN ('OPERATOR_ADMIN','OPERATOR_STAFF')
            """, (rs, row) -> new Scope(rs.getLong("operator_id"), "OPERATOR_ADMIN".equals(rs.getString("role"))), auth.getName());
        if (memberships.size() != 1) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "operator_membership_required");
        return memberships.get(0);
    }
    private static final String CURRENT_LOCATIONS = """
        SELECT l.id, l.name FROM locations l
        JOIN LATERAL (SELECT operator_id, operating_model FROM location_operating_model_revision
                      WHERE location_id = l.id ORDER BY id DESC LIMIT 1) r ON true
        WHERE l.is_active = true AND r.operating_model = 'OPERATOR_MANAGED' AND r.operator_id = ?
        """;

    @GetMapping("/me")
    public Map<String,Object> me(Authentication auth) {
        Scope scope = scope(auth);
        String name = jdbc.queryForObject("SELECT legal_name FROM food_court_operator WHERE id = ?", String.class, scope.operatorId());
        return Map.of("operatorName", name, "financeAccess", scope.finance(), "locations", jdbc.queryForList(CURRENT_LOCATIONS + " ORDER BY l.name", scope.operatorId()));
    }
    private void requireLocation(Scope scope, Long id) {
        if (jdbc.queryForList(CURRENT_LOCATIONS + " AND l.id = ?", scope.operatorId(), id).isEmpty())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "operator_location_access_denied");
    }
    @GetMapping("/locations/{id}/orders")
    public List<Map<String,Object>> orders(Authentication auth, @PathVariable Long id) {
        Scope scope = scope(auth);
        requireLocation(scope, id);
        // No customer phone, payment credentials or unrelated historic operator orders.
        return jdbc.queryForList("""
            SELECT r.order_id AS "orderId", r.order_number AS "orderNumber", r.status, r.created_at AS "createdAt",
                   r.payment_status AS "paymentStatus", o.pre_order AS "preOrder",
                   (SELECT string_agg(coalesce(mi.name, 'Item ' || oi.item_id) || ' × ' || oi.quantity, ', ' ORDER BY oi.id)
                    FROM order_item oi LEFT JOIN menu_item mi ON mi.id = oi.item_id WHERE oi.order_id = r.order_id) AS items
            FROM operating_order_commission_review r JOIN orders o ON o.id = r.order_id
            WHERE r.location_id = ? AND r.operator_id = ? AND r.operating_model = 'OPERATOR_MANAGED'
            ORDER BY r.order_id DESC LIMIT 100
            """, id, scope.operatorId());
    }

    public record StatusRequest(String status) {}
    @PatchMapping("/locations/{id}/orders/{orderId}/status")
    @Transactional
    public Map<String,Object> status(Authentication auth, @PathVariable Long id, @PathVariable Long orderId, @RequestBody StatusRequest request) {
        Scope scope = scope(auth);
        // Serialize against agreement changes and validate the current assignment.
        if (jdbc.queryForList("SELECT id FROM locations WHERE id = ? FOR UPDATE", id).isEmpty())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "operator_location_access_denied");
        requireLocation(scope, id);
        var rows = jdbc.queryForList("""
            SELECT o.status FROM orders o JOIN operating_order_attribution a ON a.order_id = o.id
            JOIN location_operating_model_revision r ON r.id = a.revision_id
            WHERE o.id = ? AND o.location_id = ? AND r.location_id = ? AND r.operator_id = ?
              AND r.operating_model = 'OPERATOR_MANAGED' AND NOT o.pre_order
            FOR UPDATE OF o
            """, orderId, id, id, scope.operatorId());
        if (rows.size() != 1) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "operator_order_access_denied");
        String current = String.valueOf(rows.get(0).get("status"));
        String next = switch (current) {
            case "ORDER_PLACED" -> "PREPARING";
            case "PREPARING" -> "READY";
            case "READY" -> "COMPLETED";
            default -> "";
        };
        if (next.isEmpty() || !next.equals(request.status()))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "invalid_operator_order_transition");
        var change = new com.broandbro.qrapp.dto.AdminOrderUpdateRequest();
        change.setStatus(next);
        // Reuse the existing kitchen eligibility, payment gate and status-history workflow.
        orderService.updateAdminOrder(orderId, change, auth.getName(), java.util.Optional.of(List.of(id)), scope.finance());
        return Map.of("status", next);
    }

    @GetMapping("/locations/{id}/commission-review")
    public Map<String,Object> commissions(Authentication auth, @PathVariable Long id,
            @RequestParam LocalDate from, @RequestParam LocalDate to) {
        Scope scope = scope(auth);
        requireLocation(scope, id);
        if (!scope.finance()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "operator_finance_access_denied");
        validateDates(from, to);
        return jdbc.queryForMap("""
            SELECT count(*) AS "attributedOrders", count(eligible_sales) AS "eligibleOrders",
                   count(*) - count(eligible_sales) AS "excludedOrders",
                   coalesce(sum(eligible_sales),0) AS "eligibleSales",
                   coalesce(sum(food_sales),0) AS "foodSales",
                   coalesce(sum(mrp_sales) FILTER (WHERE eligible_sales IS NOT NULL),0) AS "mrpSales",
                   coalesce(sum(app_commission),0) AS "appCommission",
                   coalesce(sum(space_commission_amount),0) AS "spaceCommission",
                   coalesce(sum(mrp_share),0) AS "mrpShare", coalesce(sum(mrp_handling),0) AS "mrpHandling"
            FROM operating_order_commission_review
            WHERE location_id = ? AND operator_id = ? AND operating_model = 'OPERATOR_MANAGED'
              AND created_at >= ? AND created_at < ?
            """, id, scope.operatorId(), from.atStartOfDay(), to.plusDays(1).atStartOfDay());
    }
    /** What each statement is made of. Packed products are shown apart because their GST is the operator's to pay. */
    private static final String PARTS = """
            CROSS JOIN LATERAL (
              SELECT count(*) AS "orders",
                coalesce(sum(x.eligible_sales-CASE WHEN x.mrp_seller IS NULL THEN 0 ELSE x.mrp_sales END),0) AS "foodSales",
                coalesce(sum(x.mrp_sales) FILTER(WHERE x.mrp_seller='OPERATOR'),0) AS "mrpSales",
                coalesce(sum(x.mrp_tax) FILTER(WHERE x.mrp_seller='OPERATOR'),0) AS "mrpTax",
                coalesce(sum(x.app_commission),0) AS "platformFee",coalesce(sum(x.space_commission),0) AS "revenueShare",
                coalesce(sum(x.mrp_share),0) AS "mrpShare",coalesce(sum(x.mrp_handling),0) AS "mrpHandling"
              FROM operator_settlement_draft_line x WHERE x.draft_id=d.id AND NOT x.voided
            ) s
            """;
    @GetMapping("/settlements")
    public List<Map<String,Object>> settlements(Authentication auth) {
        Scope scope=scope(auth);
        if(!scope.finance())throw new ResponseStatusException(HttpStatus.FORBIDDEN,"operator_finance_access_denied");
        // Historical statements remain accessible only to their original operator.
        return jdbc.queryForList("""
            SELECT d.id,l.name AS "locationName",d.period_from AS "periodFrom",d.period_to AS "periodTo",
              d.approved_amount AS "approvedAmount",d.approved_gateway_charges AS "gatewayCharges",
              d.refund_deduction AS "refundDeduction",d.collection_adjustment AS "collectionAdjustment",
              d.approved_at AS "approvedAt",coalesce(p.state,'APPROVED') AS "payoutState",p.confirmed_at AS "confirmedAt",
              d.commission_tax AS "commissionTax",d.withholding,s.*
            FROM operator_settlement_draft d JOIN locations l ON l.id=d.location_id
            LEFT JOIN operator_payout p ON p.draft_id=d.id
            """+PARTS+"""
            WHERE d.operator_id=? AND d.approved_at IS NOT NULL AND d.voided_at IS NULL
            ORDER BY d.id DESC LIMIT 100
            """,scope.operatorId());
    }
    /**
     * Canonical ADMIN accounts created by operator onboarding may read approved
     * statements only for their selected, currently assigned operator food court.
     * All grants, membership and operating-model checks are in the same SQL read.
     */
    @GetMapping("/location-admin/settlements")
    @PreAuthorize("hasRole('ADMIN')")
    public List<Map<String,Object>> locationAdminSettlements(Authentication auth, @RequestParam Long locationId) {
        return jdbc.queryForList("""
            SELECT d.id,l.name AS "locationName",d.period_from AS "periodFrom",d.period_to AS "periodTo",
              d.approved_amount AS "approvedAmount",d.approved_gateway_charges AS "gatewayCharges",
              d.refund_deduction AS "refundDeduction",d.collection_adjustment AS "collectionAdjustment",
              d.approved_at AS "approvedAt",coalesce(p.state,'APPROVED') AS "payoutState",p.confirmed_at AS "confirmedAt",
              d.commission_tax AS "commissionTax",d.withholding,s.*
            FROM users u
            JOIN user_location_access g ON g.user_id=u.id AND g.active AND g.role='ADMIN'
            JOIN locations l ON l.id=g.location_id AND l.is_active
            JOIN food_court_operator_user m ON m.user_id=u.id AND m.active
            JOIN LATERAL (
              SELECT operator_id,operating_model FROM location_operating_model_revision
              WHERE location_id=l.id ORDER BY id DESC LIMIT 1
            ) r ON r.operator_id=m.operator_id AND r.operating_model='OPERATOR_MANAGED'
            JOIN operator_settlement_draft d ON d.location_id=l.id AND d.operator_id=m.operator_id
            LEFT JOIN operator_payout p ON p.draft_id=d.id
            """+PARTS+"""
            WHERE u.phone=? AND l.id=? AND u.active AND u.role='ADMIN' AND NOT u.is_super_user
              AND NOT u.must_change_password AND d.approved_at IS NOT NULL AND d.voided_at IS NULL
            ORDER BY d.id DESC LIMIT 100
            """, auth.getName(), locationId);
    }

    static void validateDates(LocalDate from, LocalDate to) {
        if (from == null || to == null || to.isBefore(from) || java.time.temporal.ChronoUnit.DAYS.between(from,to) > 92)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_review_period");
    }
}
