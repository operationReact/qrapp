package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/operating-models")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class OperatingModelController {
    private final JdbcTemplate jdbc;
    public OperatingModelController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record OperatorRequest(String legalName, String contactName, String contactPhone) {}
    public record ModelRequest(String operatingModel, Long operatorId, BigDecimal platformCommission,
                               BigDecimal spaceCommission, String settlementCycle, Long expectedRevisionId) {}

    @GetMapping("/operators")
    public List<Map<String,Object>> operators() {
        return jdbc.queryForList("SELECT id, legal_name AS \"legalName\", contact_name AS \"contactName\", contact_phone AS \"contactPhone\" FROM food_court_operator ORDER BY legal_name, id");
    }

    @PostMapping("/operators")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,Object> createOperator(@RequestBody OperatorRequest request, Authentication auth) {
        String name = clean(request.legalName(), 200);
        if (name == null) throw bad("operator_name_required");
        try {
            Long id = jdbc.queryForObject("INSERT INTO food_court_operator(legal_name, contact_name, contact_phone, created_by) VALUES (?, ?, ?, ?) RETURNING id",
                Long.class, name, clean(request.contactName(), 160), clean(request.contactPhone(), 40), auth.getName());
            return Map.of("id", id);
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "operator_name_exists");
        }
    }

    @GetMapping("/locations")
    public List<Map<String,Object>> locations() {
        return jdbc.queryForList("""
            SELECT l.id, l.name, l.is_active AS active,
                   r.id AS "revisionId", r.operating_model AS "operatingModel",
                   r.operator_id AS "operatorId", o.legal_name AS "operatorName",
                   r.platform_commission AS "platformCommission", r.space_commission AS "spaceCommission",
                   r.settlement_cycle AS "settlementCycle", r.created_at AS "updatedAt"
            FROM locations l
            LEFT JOIN LATERAL (SELECT * FROM location_operating_model_revision
                WHERE location_id = l.id ORDER BY id DESC LIMIT 1) r ON true
            LEFT JOIN food_court_operator o ON o.id = r.operator_id
            ORDER BY l.name, l.id
            """);
    }

    @PutMapping("/locations/{id}")
    @Transactional
    public Map<String,Object> configure(@PathVariable Long id, @RequestBody ModelRequest request, Authentication auth) {
        validate(request);
        // Lock location before reading the current revision to reject concurrent stale edits.
        if (jdbc.queryForList("SELECT id FROM locations WHERE id = ? FOR UPDATE", id).isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "location_not_found");
        Long current = jdbc.queryForObject("SELECT max(id) FROM location_operating_model_revision WHERE location_id = ?", Long.class, id);
        if (!java.util.Objects.equals(current, request.expectedRevisionId()))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "configuration_changed_refresh");
        if (request.operatorId() != null && !Boolean.TRUE.equals(jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM food_court_operator WHERE id = ?)", Boolean.class, request.operatorId())))
            throw bad("operator_not_found");
        Long revision = jdbc.queryForObject("""
            INSERT INTO location_operating_model_revision(location_id, operating_model, operator_id,
                platform_commission, space_commission, settlement_cycle, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
            """, Long.class, id, request.operatingModel(), request.operatorId(), request.platformCommission(),
            request.spaceCommission(), request.settlementCycle(), auth.getName());
        return Map.of("revisionId", revision);
    }

    static void validate(ModelRequest r) {
        if (r.operatingModel() == null || !Set.of("SELF_OPERATED", "OPERATOR_MANAGED").contains(r.operatingModel())
            || !validRate(r.platformCommission()) || !validRate(r.spaceCommission())
            || r.platformCommission().add(r.spaceCommission()).compareTo(BigDecimal.valueOf(100)) > 0)
            throw bad("invalid_operating_model_or_rates");
        if ("SELF_OPERATED".equals(r.operatingModel())) {
            if (r.operatorId() != null || r.settlementCycle() != null || r.platformCommission().signum() != 0 || r.spaceCommission().signum() != 0)
                throw bad("self_operated_cannot_have_operator_fees");
        } else if (r.operatorId() == null || r.settlementCycle() == null || !Set.of("DAILY", "WEEKLY", "MONTHLY").contains(r.settlementCycle())) {
            throw bad("operator_and_settlement_cycle_required");
        }
    }

    private static boolean validRate(BigDecimal n) {
        return n != null && n.signum() >= 0 && n.stripTrailingZeros().scale() <= 2 && n.compareTo(BigDecimal.valueOf(100)) <= 0;
    }
    private static String clean(String value, int max) {
        if (value == null || value.isBlank()) return null;
        String result = value.trim();
        if (result.length() > max) throw bad("field_too_long");
        return result;
    }
    private static ResponseStatusException bad(String code) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, code); }
}
