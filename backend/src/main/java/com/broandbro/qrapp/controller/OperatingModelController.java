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
    private final com.broandbro.qrapp.repository.UserRepository users;
    private final org.springframework.security.crypto.password.PasswordEncoder encoder;
    public OperatingModelController(JdbcTemplate jdbc, com.broandbro.qrapp.repository.UserRepository users,
            org.springframework.security.crypto.password.PasswordEncoder encoder) {
        this.jdbc = jdbc; this.users = users; this.encoder = encoder;
    }

    public record AccountRequest(String name, String phone, String password, String role) {}

    @GetMapping("/operators/{id}/accounts")
    public List<Map<String,Object>> accounts(@PathVariable Long id) {
        return jdbc.queryForList("""
            SELECT u.id, u.name, u.phone, u.role, m.active AS "switchedOn", (m.active AND u.active) AS active
            FROM food_court_operator_user m JOIN users u ON u.id = m.user_id
            WHERE m.operator_id = ? ORDER BY u.name, u.id
            """, id);
    }

    @PostMapping("/operators/{id}/accounts")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String,Object> createAccount(@PathVariable Long id, @RequestBody AccountRequest request, Authentication auth) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM food_court_operator WHERE id = ? AND removed_at IS NULL)", Boolean.class, id)))
            throw bad("operator_not_found");
        if (request.role() == null || !Set.of("OPERATOR_ADMIN","OPERATOR_STAFF").contains(request.role())) throw bad("operator_role_required");
        String name = clean(request.name(), 160);
        if (name == null || request.password() == null || request.password().length() < 12 || request.password().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72)
            throw bad("name_and_strong_temporary_password_required");
        String phone;
        try { phone = com.broandbro.qrapp.otp.PhoneNumberNormalizer.normalize(request.phone()); }
        catch (RuntimeException ex) { throw bad("invalid_phone"); }
        if (users.findByPhone(phone).isPresent() || users.findByPhone(phone.substring(3)).isPresent())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "phone_already_registered");
        var user = com.broandbro.qrapp.entity.User.builder()
            .name(name).phone(phone).password(encoder.encode(request.password()))
            .role(com.broandbro.qrapp.entity.UserRole.valueOf(request.role()))
            .isAdmin(false).isSuperUser(false).active(true).termsAccepted(false).mustChangePassword(true).build();
        user = users.saveAndFlush(user);
        jdbc.update("INSERT INTO food_court_operator_user(user_id,operator_id,created_by) VALUES (?,?,?)", user.getId(), id, auth.getName());
        return Map.of("id", user.getId());
    }

    @PatchMapping("/operators/{id}/accounts/{userId}")
    @Transactional
    public Map<String,Object> accountStatus(@PathVariable Long id, @PathVariable Long userId,
            @RequestParam boolean active) {
        if (jdbc.queryForList("SELECT id FROM food_court_operator WHERE id = ? AND removed_at IS NULL FOR UPDATE", id).isEmpty()) throw bad("operator_not_found");
        int count = jdbc.update("UPDATE food_court_operator_user SET active = ? WHERE operator_id = ? AND user_id = ?", active, id, userId);
        if (count != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "operator_account_not_found");
        followFoodCourts(id);
        return Map.of("active", active);
    }

    @GetMapping("/commission-review")
    public List<Map<String,Object>> commissionReview(@RequestParam java.time.LocalDate from, @RequestParam java.time.LocalDate to) {
        OperatorPortalController.validateDates(from, to);
        return jdbc.queryForList("""
            SELECT l.id AS "locationId", l.name AS "locationName", r.operating_model AS "operatingModel",
                   r.operator_id AS "operatorId", op.legal_name AS "operatorName",
                   count(*) AS "attributedOrders", count(r.eligible_sales) AS "eligibleOrders",
                   count(*) - count(r.eligible_sales) AS "excludedOrders",
                   coalesce(sum(r.eligible_sales),0) AS "eligibleSales",
                   coalesce(sum(round(r.eligible_sales * r.platform_commission / 100,2)),0) AS "appCommission",
                   coalesce(sum(round(r.eligible_sales * r.space_commission / 100,2)),0) AS "spaceCommission"
            FROM operating_order_commission_review r JOIN locations l ON l.id = r.location_id
            LEFT JOIN food_court_operator op ON op.id = r.operator_id
            WHERE r.created_at >= ? AND r.created_at < ?
            GROUP BY l.id,l.name,r.operating_model,r.operator_id,op.legal_name
            ORDER BY l.name,r.operating_model,op.legal_name
            """, from.atStartOfDay(), to.plusDays(1).atStartOfDay());
    }


    public record OperatorRequest(String legalName, String contactName, String contactPhone) {}
    public record ModelRequest(String operatingModel, Long operatorId, BigDecimal platformCommission,
                               BigDecimal spaceCommission, String settlementCycle, Long expectedRevisionId) {}

    @GetMapping("/operators")
    public List<Map<String,Object>> operators() {
        return jdbc.queryForList("SELECT o.id, o.legal_name AS \"legalName\", o.contact_name AS \"contactName\", o.contact_phone AS \"contactPhone\", o.removed_at AS \"removedAt\", ("
            + records("o.id") + ") AS \"hasRecords\" FROM food_court_operator o ORDER BY o.legal_name, o.id");
    }

    @PostMapping("/operators")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,Object> createOperator(@RequestBody OperatorRequest request, Authentication auth) {
        String name = clean(request.legalName(), 200);
        if (name == null) throw bad("operator_name_required");
        if (name.equalsIgnoreCase(ItemPricingController.DEFAULT_OPERATOR)) throw new ResponseStatusException(HttpStatus.CONFLICT, "operator_name_exists");
        try {
            Long id = jdbc.queryForObject("INSERT INTO food_court_operator(legal_name, contact_name, contact_phone, created_by) VALUES (?, ?, ?, ?) RETURNING id",
                Long.class, name, clean(request.contactName(), 160), clean(request.contactPhone(), 40), auth.getName());
            return Map.of("id", id);
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "operator_name_exists");
        }
    }

    @PatchMapping("/operators/{id}")
    @Transactional
    public Map<String,Object> editOperator(@PathVariable Long id, @RequestBody OperatorRequest request) {
        String name = clean(request.legalName(), 200);
        if (name == null) throw bad("operator_name_required");
        if (name.equalsIgnoreCase(ItemPricingController.DEFAULT_OPERATOR)) throw new ResponseStatusException(HttpStatus.CONFLICT, "operator_name_exists");
        try {
            if (jdbc.update("UPDATE food_court_operator SET legal_name = ?, contact_name = ?, contact_phone = ? WHERE id = ? AND removed_at IS NULL",
                    name, clean(request.contactName(), 160), clean(request.contactPhone(), 40), id) != 1) throw bad("operator_not_found");
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "operator_name_exists");
        }
        return Map.of("id", id);
    }

    /** Who runs one of their food courts next. No operator means Bro &amp; Bro. */
    public record Next(Long locationId, Long operatorId) {}
    public record Removal(List<Next> next) {}

    /** Hands over their food courts and ends their logins. Without any records they are deleted; otherwise they are only hidden, and can come back. */
    @PostMapping("/operators/{id}/remove")
    @Transactional
    public Map<String,Object> removeOperator(@PathVariable Long id, @RequestBody Removal request, Authentication auth) {
        if (jdbc.queryForList("SELECT id FROM food_court_operator WHERE id = ? AND removed_at IS NULL FOR UPDATE", id).isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "operator_not_found");
        var next = new java.util.TreeMap<Long,Long>();
        for (Next choice : request.next() == null ? List.<Next>of() : request.next()) {
            if (choice.locationId() == null || id.equals(choice.operatorId())) throw bad("operator_not_found");
            next.put(choice.locationId(), choice.operatorId());
        }
        if (!next.keySet().equals(new java.util.HashSet<>(jdbc.queryForList(RUNS.formatted("?"), Long.class, id))))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "configuration_changed_refresh");
        for (var choice : next.entrySet()) {
            Long revision = jdbc.queryForObject("SELECT max(id) FROM location_operating_model_revision WHERE location_id = ?", Long.class, choice.getKey());
            boolean ours = choice.getValue() == null;
            configure(choice.getKey(), new ModelRequest(ours ? "SELF_OPERATED" : "OPERATOR_MANAGED", choice.getValue(), null, null, ours ? null : "DAILY", revision), auth);
        }
        jdbc.update("UPDATE food_court_operator_user SET active = false WHERE operator_id = ?", id);
        followFoodCourts(id);
        boolean keep = Boolean.TRUE.equals(jdbc.queryForObject("SELECT " + records("o.id") + " FROM food_court_operator o WHERE o.id = ?", Boolean.class, id));
        if (keep) jdbc.update("UPDATE food_court_operator SET removed_at = now(), removed_by = ? WHERE id = ?", auth.getName(), id);
        else erase(id);
        return Map.of("deleted", !keep);
    }

    @PostMapping("/operators/{id}/restore")
    @Transactional
    public Map<String,Object> restoreOperator(@PathVariable Long id) {
        if (jdbc.update("UPDATE food_court_operator SET removed_at = NULL, removed_by = NULL WHERE id = ? AND removed_at IS NOT NULL", id) != 1)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "operator_not_found");
        return Map.of("id", id);
    }

    /** Without this the app-wide handler would hide why something was refused. */
    @ExceptionHandler(ResponseStatusException.class)
    org.springframework.http.ResponseEntity<Map<String,String>> refused(ResponseStatusException ex) {
        return org.springframework.http.ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", String.valueOf(ex.getReason())));
    }

    /** The food courts an operator runs now. */
    private static final String RUNS = """
        SELECT l.id FROM locations l JOIN LATERAL (SELECT operator_id FROM location_operating_model_revision
            WHERE location_id = l.id ORDER BY id DESC LIMIT 1) r ON r.operator_id = %s""";
    /** What goes away with an operator who never had an order. Anything else that names them is a record to keep. */
    private static final Set<String> OWN = Set.of("location_operating_model_revision", "food_court_operator_user", "operator_onboarding");

    /** Whether an order, a payout, a bill, a team member or anything else still names this operator. Reads the links from the database, so a new table counts by itself. */
    private String records(String operator) {
        var sql = new StringBuilder("EXISTS (SELECT 1 FROM operating_order_attribution a JOIN location_operating_model_revision r ON r.id = a.revision_id WHERE r.operator_id = " + operator + ")");
        for (var link : jdbc.queryForList("""
                SELECT c.conrelid::regclass::text AS source, t.relname AS name, quote_ident(a.attname) AS field FROM pg_constraint c
                JOIN pg_class t ON t.oid = c.conrelid JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                WHERE c.contype = 'f' AND c.confrelid = 'food_court_operator'::regclass ORDER BY 1, 3
                """))
            if (!OWN.contains((String) link.get("name"))) sql.append(" OR EXISTS (SELECT 1 FROM ").append(link.get("source")).append(" k WHERE k.").append(link.get("field")).append(" = ").append(operator).append(")");
        return sql.toString();
    }

    /** Their application, agreement, logins and unused settings. The phone number is freed, so that they can be invited again. */
    private void erase(Long id) {
        String theirs = " IN (SELECT id FROM operator_onboarding WHERE operator_id = ?)", agreements = " IN (SELECT id FROM operator_agreement WHERE onboarding_id" + theirs + ")";
        for (String sql : List.of("DELETE FROM operator_agreement_audit WHERE agreement_id" + agreements, "DELETE FROM operator_agreement_signing_request WHERE agreement_id" + agreements,
                "DELETE FROM operator_agreement WHERE onboarding_id" + theirs, "DELETE FROM operator_signed_agreement WHERE onboarding_id" + theirs, "DELETE FROM operator_onboarding_bank WHERE onboarding_id" + theirs,
                "DELETE FROM operator_onboarding_audit WHERE onboarding_id" + theirs, "DELETE FROM operator_onboarding WHERE operator_id = ?",
                "UPDATE operator_onboarding SET expected_revision_id = NULL WHERE expected_revision_id IN (SELECT id FROM location_operating_model_revision WHERE operator_id = ?)",
                "DELETE FROM location_operating_model_revision WHERE operator_id = ?",
                "UPDATE users SET active = false, token = NULL, phone = 'deleted-user-' || id WHERE id IN (SELECT user_id FROM food_court_operator_user WHERE operator_id = ?)",
                "DELETE FROM food_court_operator_user WHERE operator_id = ?", "DELETE FROM food_court_operator WHERE id = ?")) jdbc.update(sql, id);
    }

    /** A food court got someone new: an open invitation for it ends, the last operator's people lose it, and the next one's logins gain it. */
    private void handOver(Long location, Long before, Long next, Authentication auth) {
        for (Long invitation : jdbc.queryForList("SELECT id FROM operator_onboarding WHERE location_id = ? AND status IN ('INVITED','SUBMITTED','CHANGES_REQUIRED','APPROVED') FOR UPDATE", Long.class, location)) {
            jdbc.update("UPDATE operator_onboarding SET status = 'REVOKED', invite_hash = NULL, activation_hash = NULL, updated_at = now() WHERE id = ?", invitation);
            jdbc.update("INSERT INTO operator_onboarding_audit(onboarding_id,event,actor) VALUES (?,'REVOKED',?)", invitation, auth.getName());
        }
        if (before != null && !before.equals(next)) {
            // The team that this operator added at this food court.
            jdbc.update("""
                UPDATE users u SET active = false, token = NULL FROM location_admin_staff s
                WHERE s.location_id = ? AND s.operator_id = ? AND u.id = s.user_id AND u.role IN ('MANAGER','KITCHEN_STAFF')
                """, location, before);
            jdbc.update("""
                UPDATE user_location_access g SET active = false FROM location_admin_staff s
                WHERE s.location_id = ? AND s.operator_id = ? AND g.user_id = s.user_id AND g.location_id = s.location_id
                """, location, before);
            followFoodCourts(before);
        }
        if (next != null) followFoodCourts(next);
    }

    /**
     * An operator's own logins open exactly the food courts they run now. One that is switched on but has no food court can't sign in,
     * and works again as soon as there is one.
     */
    private void followFoodCourts(Long operator) {
        String runs = RUNS.formatted("m.operator_id"), theirs = " FROM food_court_operator_user m WHERE m.operator_id = ? AND u.id = m.user_id AND u.role = 'ADMIN' ",
            open = "EXISTS (SELECT 1 FROM user_location_access g WHERE g.user_id = u.id AND g.active)";
        jdbc.update("UPDATE users u SET active = true" + theirs + "AND m.active AND NOT u.active AND NOT " + open + " AND EXISTS (" + runs + ")", operator);
        jdbc.update("""
            UPDATE user_location_access g SET active = false FROM food_court_operator_user m JOIN users u ON u.id = m.user_id
            WHERE m.operator_id = ? AND u.role = 'ADMIN' AND g.user_id = m.user_id AND g.active
              AND g.location_id IN (SELECT location_id FROM location_operating_model_revision WHERE operator_id = m.operator_id)
              AND (NOT m.active OR g.location_id NOT IN (""" + runs + "))", operator);
        jdbc.update("""
            INSERT INTO user_location_access(user_id, location_id, role, active)
            SELECT m.user_id, c.id, 'ADMIN', true FROM food_court_operator_user m JOIN users u ON u.id = m.user_id JOIN LATERAL (""" + runs + """
            ) c ON true WHERE m.operator_id = ? AND m.active AND u.role = 'ADMIN'
            ON CONFLICT (user_id, location_id) DO UPDATE SET active = true, role = 'ADMIN'
            """, operator);
        jdbc.update("UPDATE users u SET default_location_id = (SELECT min(g.location_id) FROM user_location_access g WHERE g.user_id = u.id AND g.active)" + theirs
            + "AND " + open + " AND NOT EXISTS (SELECT 1 FROM user_location_access g WHERE g.user_id = u.id AND g.active AND g.location_id = u.default_location_id)", operator);
        jdbc.update("UPDATE users u SET active = false, token = NULL" + theirs + "AND u.active AND (NOT m.active OR NOT " + open + ")", operator);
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
        // Lock location before reading the current revision to reject concurrent stale edits.
        if (jdbc.queryForList("SELECT id FROM locations WHERE id = ? FOR UPDATE", id).isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "location_not_found");
        Long current = jdbc.queryForObject("SELECT max(id) FROM location_operating_model_revision WHERE location_id = ?", Long.class, id);
        if (!java.util.Objects.equals(current, request.expectedRevisionId()))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "configuration_changed_refresh");
        if (request.platformCommission() == null && request.spaceCommission() == null) request = withMargin(id, request);
        validate(request);
        if (request.operatorId() != null && !Boolean.TRUE.equals(jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM food_court_operator WHERE id = ? AND removed_at IS NULL)", Boolean.class, request.operatorId())))
            throw bad("operator_not_found");
        var before = jdbc.queryForList("SELECT operating_model, operator_id FROM location_operating_model_revision WHERE id = ?", current);
        Long revision = jdbc.queryForObject("""
            INSERT INTO location_operating_model_revision(location_id, operating_model, operator_id,
                platform_commission, space_commission, settlement_cycle, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
            """, Long.class, id, request.operatingModel(), request.operatorId(), request.platformCommission(),
            request.spaceCommission(), request.settlementCycle(), auth.getName());
        boolean changed = before.isEmpty() || !java.util.Objects.equals(before.get(0).get("operating_model"), request.operatingModel())
            || !java.util.Objects.equals(before.get(0).get("operator_id"), request.operatorId());
        if (changed) handOver(id, before.isEmpty() ? null : (Long) before.get(0).get("operator_id"), request.operatorId(), auth);
        return Map.of("revisionId", revision);
    }

    /** Our margin is one setting, not a choice for each food court. One that an operator already runs keeps the margin it has. */
    private ModelRequest withMargin(Long location, ModelRequest r) {
        BigDecimal fee = BigDecimal.ZERO, share = BigDecimal.ZERO;
        if ("OPERATOR_MANAGED".equals(r.operatingModel())) {
            var now = jdbc.queryForList("SELECT operating_model, platform_commission, space_commission FROM location_operating_model_revision WHERE location_id = ? ORDER BY id DESC LIMIT 1", location);
            if (!now.isEmpty() && "OPERATOR_MANAGED".equals(now.get(0).get("operating_model"))) {
                fee = (BigDecimal) now.get(0).get("platform_commission");
                share = (BigDecimal) now.get(0).get("space_commission");
            } else {
                var rates = ItemPricingController.rates(jdbc);
                fee = rates.platformFee();
                share = rates.revenueShare();
            }
        }
        return new ModelRequest(r.operatingModel(), r.operatorId(), fee, share, r.settlementCycle(), r.expectedRevisionId());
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

    public record DraftRequest(Long operatorId, Long locationId, java.time.LocalDate from, java.time.LocalDate to,
            BigDecimal gatewayCharges, BigDecimal commissionTax, BigDecimal withholding, String reconciliationReference) {}

    @GetMapping("/settlement-drafts")
    public List<Map<String,Object>> drafts() {
        return jdbc.queryForList("""
            SELECT d.id,d.operator_id AS "operatorId",d.location_id AS "locationId",
              op.legal_name AS "operatorName",l.name AS "locationName",d.period_from AS "periodFrom",d.period_to AS "periodTo",
              d.gateway_charges AS "gatewayCharges",d.commission_tax AS "commissionTax",d.withholding,
              d.reconciliation_reference AS "reconciliationReference",d.voided_at AS "voidedAt",
              d.approved_at AS "approvedAt",d.approved_by AS "approvedBy",d.approved_amount AS "approvedAmount",
              d.refund_deduction AS "refundDeduction",d.collection_adjustment AS "collectionAdjustment",d.approved_gateway_charges AS "approvedGatewayCharges",
              (SELECT p.state FROM operator_payout p WHERE p.draft_id=d.id) AS "payoutState",
              count(dl.operator_credit) AS "approvedPayoutOrders",coalesce(sum(dl.operator_credit),0) AS "approvedPayout",
              count(dl.order_id) AS "orders",coalesce(sum(dl.eligible_sales),0) AS "eligibleSales",
              coalesce(sum(dl.customer_tax),0) AS "customerTax",coalesce(sum(dl.app_commission),0) AS "appCommission",
              coalesce(sum(dl.space_commission),0) AS "spaceCommission",
              coalesce(sum(dl.eligible_sales-dl.app_commission-dl.space_commission),0)
                  -d.gateway_charges-d.commission_tax-d.withholding AS "reviewAmount"
            FROM operator_settlement_draft d JOIN food_court_operator op ON op.id=d.operator_id
            JOIN locations l ON l.id=d.location_id LEFT JOIN operator_settlement_draft_line dl ON dl.draft_id=d.id
            GROUP BY d.id,op.legal_name,l.name ORDER BY d.id DESC LIMIT 100
            """);
    }

    @PostMapping("/settlement-drafts")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String,Object> createDraft(@RequestBody DraftRequest request, Authentication auth) {
        OperatorPortalController.validateDates(request.from(),request.to());
        String reference=clean(request.reconciliationReference(),200);
        if (request.operatorId()==null || request.locationId()==null || reference==null
            || !validMoney(request.gatewayCharges()) || !validMoney(request.commissionTax()) || !validMoney(request.withholding()))
            throw bad("reconciled_charges_and_reference_required");
        if (jdbc.queryForList("SELECT id FROM locations WHERE id=? FOR UPDATE", request.locationId()).isEmpty())
            throw bad("location_not_found");
        if (!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM food_court_operator WHERE id=?)",Boolean.class,request.operatorId())))
            throw bad("operator_not_found");
        Long draftId=jdbc.queryForObject("""
            INSERT INTO operator_settlement_draft(operator_id,location_id,period_from,period_to,gateway_charges,commission_tax,withholding,reconciliation_reference,created_by)
            VALUES (?,?,?,?,?,?,?,?,?) RETURNING id
            """,Long.class,request.operatorId(),request.locationId(),request.from(),request.to(),request.gatewayCharges(),
            request.commissionTax(),request.withholding(),reference,auth.getName());
        // Offers are ours to pay for: percentages are taken on the price before the offer, and the offer comes out of our fee.
        int lines=jdbc.update("""
            INSERT INTO operator_settlement_draft_line(draft_id,order_id,revision_id,eligible_sales,customer_tax,app_commission,space_commission,operator_credit)
            SELECT ?,r.order_id,r.revision_id,r.eligible_sales,r.tax,
              coalesce(r.eligible_sales-c.amount,round((r.eligible_sales+r.offer_discount)*r.platform_commission/100,2)-r.offer_discount),
              CASE WHEN c.amount IS NULL THEN round((r.eligible_sales+r.offer_discount)*r.space_commission/100,2) ELSE 0 END,c.amount
            FROM operating_order_commission_review r LEFT JOIN operator_order_credit c ON c.order_id=r.order_id
            WHERE r.operator_id=? AND r.location_id=? AND r.eligible_sales IS NOT NULL
              AND r.created_at>=? AND r.created_at<?
              AND NOT EXISTS (SELECT 1 FROM operator_settlement_draft_line x WHERE x.order_id=r.order_id AND NOT x.voided)
            """,draftId,request.operatorId(),request.locationId(),request.from().atStartOfDay(),request.to().plusDays(1).atStartOfDay());
        if (lines==0) throw new ResponseStatusException(HttpStatus.CONFLICT,"no_unallocated_eligible_orders");
        // Orders with an approved payout carry no payment fee and no tax on our fees. If every order is one, nothing is deducted.
        jdbc.update("""
            UPDATE operator_settlement_draft SET gateway_charges=0,commission_tax=0 WHERE id=?
              AND NOT EXISTS (SELECT 1 FROM operator_settlement_draft_line WHERE draft_id=? AND operator_credit IS NULL)
            """,draftId,draftId);
        return Map.of("id",draftId,"orders",lines);
    }

    @GetMapping("/settlement-drafts/{id}/lines")
    public List<Map<String,Object>> draftLines(@PathVariable Long id) {
        return jdbc.queryForList("""
            SELECT dl.order_id AS "orderId",o.order_number AS "orderNumber",dl.revision_id AS "revisionId",
              dl.eligible_sales AS "eligibleSales",dl.customer_tax AS "customerTax",dl.app_commission AS "appCommission",
              dl.space_commission AS "spaceCommission",dl.operator_credit AS "operatorCredit",
              (r.eligible_sales IS DISTINCT FROM dl.eligible_sales) AS "requiresReconciliation"
            FROM operator_settlement_draft_line dl JOIN orders o ON o.id=dl.order_id
            LEFT JOIN operating_order_commission_review r ON r.order_id=dl.order_id
            WHERE dl.draft_id=? ORDER BY dl.order_id
            """,id);
    }

    @PostMapping("/settlement-drafts/{id}/void")
    @Transactional
    public Map<String,Object> voidDraft(@PathVariable Long id, Authentication auth) {
        int changed=jdbc.update("UPDATE operator_settlement_draft SET voided_at=now(),voided_by=? WHERE id=? AND voided_at IS NULL AND approved_at IS NULL",auth.getName(),id);
        if(changed!=1) throw new ResponseStatusException(HttpStatus.CONFLICT,"draft_not_active");
        jdbc.update("UPDATE operator_settlement_draft_line SET voided=true WHERE draft_id=?",id);
        return Map.of("voided",true);
    }

    private static boolean validMoney(BigDecimal n) {
        return n!=null && n.signum()>=0 && n.stripTrailingZeros().scale()<=2 && n.compareTo(new BigDecimal("99999999999999999.99"))<=0;
    }

}
