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
    public OperatorPortalController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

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
            SELECT order_number AS "orderNumber", status, created_at AS "createdAt"
            FROM operating_order_commission_review
            WHERE location_id = ? AND operator_id = ? AND operating_model = 'OPERATOR_MANAGED'
            ORDER BY order_id DESC LIMIT 100
            """, id, scope.operatorId());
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
                   coalesce(sum(round(eligible_sales * platform_commission / 100,2)),0) AS "appCommission",
                   coalesce(sum(round(eligible_sales * space_commission / 100,2)),0) AS "spaceCommission"
            FROM operating_order_commission_review
            WHERE location_id = ? AND operator_id = ? AND operating_model = 'OPERATOR_MANAGED'
              AND created_at >= ? AND created_at < ?
            """, id, scope.operatorId(), from.atStartOfDay(), to.plusDays(1).atStartOfDay());
    }
    static void validateDates(LocalDate from, LocalDate to) {
        if (from == null || to == null || to.isBefore(from) || java.time.temporal.ChronoUnit.DAYS.between(from,to) > 92)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_review_period");
    }
}
