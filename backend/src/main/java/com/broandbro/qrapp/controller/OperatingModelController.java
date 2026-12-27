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
            SELECT u.id, u.name, u.phone, u.role, (m.active AND u.active) AS active
            FROM food_court_operator_user m JOIN users u ON u.id = m.user_id
            WHERE m.operator_id = ? ORDER BY u.name, u.id
            """, id);
    }

    @PostMapping("/operators/{id}/accounts")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String,Object> createAccount(@PathVariable Long id, @RequestBody AccountRequest request, Authentication auth) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM food_court_operator WHERE id = ?)", Boolean.class, id)))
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
        int count = jdbc.update("UPDATE food_court_operator_user SET active = ? WHERE operator_id = ? AND user_id = ?", active, id, userId);
        if (count != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "operator_account_not_found");
        // Onboarded location admins use the regular admin console, so membership
        // changes must also revoke/restore their explicit location grant and session.
        var onboarded = jdbc.queryForList("""
            SELECT a.location_id FROM operator_onboarding a JOIN users u ON u.id=a.user_id
            WHERE a.operator_id=? AND a.user_id=? AND a.status='ACTIVE' AND u.role='ADMIN'
            """, id,userId);
        if (!onboarded.isEmpty()) {
            if (active && !Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM operator_onboarding a JOIN locations l ON l.id=a.location_id
                JOIN LATERAL (SELECT operator_id,operating_model FROM location_operating_model_revision
                    WHERE location_id=a.location_id ORDER BY id DESC LIMIT 1) r ON true
                WHERE a.operator_id=? AND a.user_id=? AND a.status='ACTIVE' AND l.is_active
                  AND r.operator_id=a.operator_id AND r.operating_model='OPERATOR_MANAGED')
                """,Boolean.class,id,userId))) throw bad("operator_location_no_longer_assigned");
            jdbc.update("""
                UPDATE user_location_access SET active=?
                WHERE user_id=? AND location_id IN
                (SELECT location_id FROM operator_onboarding WHERE operator_id=? AND user_id=? AND status='ACTIVE')
                """,active,userId,id,userId);
            jdbc.update("UPDATE users SET active=?,token=NULL WHERE id=? AND role='ADMIN'",active,userId);
        }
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
                   coalesce(sum(r.food_sales),0) AS "foodSales",
                   coalesce(sum(r.mrp_sales) FILTER (WHERE r.eligible_sales IS NOT NULL),0) AS "mrpSales",
                   coalesce(sum(r.mrp_tax) FILTER (WHERE r.eligible_sales IS NOT NULL),0) AS "mrpTax",
                   coalesce(sum(r.app_commission),0) AS "appCommission",
                   coalesce(sum(r.space_commission_amount),0) AS "spaceCommission",
                   coalesce(sum(r.mrp_share),0) AS "mrpShare", coalesce(sum(r.mrp_handling),0) AS "mrpHandling"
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
                   r.settlement_cycle AS "settlementCycle", r.created_at AS "updatedAt",
                   r.mrp_seller AS "mrpSeller", r.mrp_commission AS "mrpCommission", o.gstin AS "operatorGstin"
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
        // The MRP share is agreed with one operator, so it stays while that operator stays and never passes to the next.
        Long revision = jdbc.queryForObject("""
            INSERT INTO location_operating_model_revision(location_id, operating_model, operator_id,
                platform_commission, space_commission, settlement_cycle, created_by, mrp_seller, mrp_commission)
            SELECT ?, n.model, n.operator, ?, ?, ?, ?, c.mrp_seller, c.mrp_commission
            FROM (SELECT CAST(? AS VARCHAR) AS model, CAST(? AS BIGINT) AS operator) n
            LEFT JOIN location_operating_model_revision c ON c.id = CAST(? AS BIGINT) AND c.operator_id = n.operator
              AND n.model = 'OPERATOR_MANAGED'
            RETURNING id
            """, Long.class, id, request.platformCommission(), request.spaceCommission(), request.settlementCycle(), auth.getName(),
            request.operatingModel(), request.operatorId(), current);
        // Do not leave a former operator with admin access after reassignment.
        jdbc.update("""
            UPDATE user_location_access g SET active=false
            FROM operator_onboarding a JOIN users u ON u.id=a.user_id
            WHERE a.location_id=? AND a.status='ACTIVE' AND u.role='ADMIN'
              AND a.operator_id IS DISTINCT FROM CAST(? AS bigint)
              AND g.user_id=a.user_id AND g.location_id=a.location_id
            """,id,request.operatorId());
        jdbc.update("""
            UPDATE users u SET active=false,token=NULL FROM operator_onboarding a
            WHERE a.location_id=? AND a.status='ACTIVE' AND u.id=a.user_id AND u.role='ADMIN'
              AND a.operator_id IS DISTINCT FROM CAST(? AS bigint)
            """,id,request.operatorId());
        jdbc.update("""
            UPDATE food_court_operator_user m SET active=false FROM operator_onboarding a
            JOIN users u ON u.id=a.user_id
            WHERE a.location_id=? AND a.status='ACTIVE' AND u.role='ADMIN'
              AND a.operator_id IS DISTINCT FROM CAST(? AS bigint)
              AND m.user_id=a.user_id AND m.operator_id=a.operator_id
            """,id,request.operatorId());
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
              count(dl.order_id) AS "orders",coalesce(sum(dl.eligible_sales),0) AS "eligibleSales",
              coalesce(sum(dl.customer_tax),0) AS "customerTax",coalesce(sum(dl.app_commission),0) AS "appCommission",
              coalesce(sum(dl.space_commission),0) AS "spaceCommission",
              coalesce(sum(dl.mrp_sales) FILTER (WHERE dl.mrp_seller='OPERATOR'),0) AS "mrpSales",
              coalesce(sum(dl.mrp_tax) FILTER (WHERE dl.mrp_seller='OPERATOR'),0) AS "mrpTax",
              coalesce(sum(dl.mrp_sales) FILTER (WHERE dl.mrp_seller='COMPANY'),0) AS "companyMrpSales",
              coalesce(sum(dl.mrp_share),0) AS "mrpShare",coalesce(sum(dl.mrp_handling),0) AS "mrpHandling",
              coalesce(sum(dl.operator_due),0)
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
        int lines=jdbc.update("""
            INSERT INTO operator_settlement_draft_line(draft_id,order_id,revision_id,eligible_sales,customer_tax,app_commission,space_commission,
              mrp_seller,mrp_sales,mrp_tax,mrp_share,mrp_handling)
            SELECT ?,r.order_id,r.revision_id,r.eligible_sales,r.tax,r.app_commission,r.space_commission_amount,
              r.mrp_seller,r.mrp_sales,r.mrp_tax,r.mrp_share,r.mrp_handling
            """+UNSETTLED,draftId,request.operatorId(),request.locationId(),request.from().atStartOfDay(),request.to().plusDays(1).atStartOfDay());
        if (lines==0) throw new ResponseStatusException(HttpStatus.CONFLICT,"no_unallocated_eligible_orders");
        return Map.of("id",draftId,"orders",lines);
    }

    private static final String UNSETTLED = """
            FROM operating_order_commission_review r
            WHERE r.operator_id=? AND r.location_id=? AND r.eligible_sales IS NOT NULL
              AND r.created_at>=? AND r.created_at<?
              AND NOT EXISTS (SELECT 1 FROM operator_settlement_draft_line x WHERE x.order_id=r.order_id AND NOT x.voided)
            """;

    /** Everything a new draft would hold, with the deductions worked out, so finance checks figures instead of typing them. */
    @GetMapping("/settlement-preview")
    @Transactional(readOnly = true)
    public Map<String,Object> preview(@RequestParam Long operatorId, @RequestParam Long locationId,
            @RequestParam java.time.LocalDate from, @RequestParam java.time.LocalDate to) {
        OperatorPortalController.validateDates(from, to);
        var rates = ItemPricingController.rates(jdbc);
        BigDecimal tcsRate = MrpGstController.tcsPercent(jdbc);
        var row = new java.util.LinkedHashMap<String,Object>(jdbc.queryForMap("""
            SELECT count(*) AS "orders", coalesce(sum(r.grand_total),0) AS "collected", coalesce(sum(r.food_sales),0) AS "foodSales",
              coalesce(sum(r.tax-CASE WHEN r.mrp_seller IS NULL THEN 0 ELSE r.mrp_tax END),0) AS "foodTax",
              coalesce(sum(r.mrp_sales) FILTER(WHERE r.mrp_seller='OPERATOR'),0) AS "mrpSales",
              coalesce(sum(r.mrp_tax) FILTER(WHERE r.mrp_seller='OPERATOR'),0) AS "mrpTax",
              coalesce(sum(r.mrp_sales+r.mrp_tax) FILTER(WHERE r.mrp_seller='COMPANY'),0) AS "companyMrpCollected",
              coalesce(sum(r.app_commission),0) AS "appCommission",coalesce(sum(r.space_commission_amount),0) AS "spaceCommission",
              coalesce(sum(r.mrp_share),0) AS "mrpShare",coalesce(sum(r.mrp_handling),0) AS "mrpHandling",
              coalesce(sum(r.operator_due),0) AS "operatorDue",
              coalesce(sum(CASE WHEN o.payment_method IN ('RAZORPAY','PHONEPE') THEN
                round(coalesce(g.fee_including_tax, round(o.grand_total * ? / 100 * (1 + ? / 100), 2))
                 * (1 - CASE WHEN r.mrp_seller='COMPANY' THEN (r.mrp_sales+r.mrp_tax)/nullif(r.grand_total,0) ELSE 0 END), 2) ELSE 0 END),0) AS "gatewayCharges",
              count(*) FILTER(WHERE o.payment_method IN ('RAZORPAY','PHONEPE') AND g.order_id IS NULL) AS "gatewayEstimatedOrders"
            FROM operating_order_commission_review r JOIN orders o ON o.id=r.order_id
            LEFT JOIN operator_gateway_reconciliation g ON g.order_id=r.order_id
            WHERE r.operator_id=? AND r.location_id=? AND r.eligible_sales IS NOT NULL AND r.created_at>=? AND r.created_at<?
              AND NOT EXISTS (SELECT 1 FROM operator_settlement_draft_line x WHERE x.order_id=r.order_id AND NOT x.voided)
            """, rates.gatewayFee(), rates.gatewayTax(), operatorId, locationId, from.atStartOfDay(), to.plusDays(1).atStartOfDay()));
        BigDecimal fees = ((BigDecimal) row.get("appCommission")).add((BigDecimal) row.get("spaceCommission")).add((BigDecimal) row.get("mrpShare"));
        BigDecimal feesTax = percent(fees, rates.commissionTax()), tcs = percent((BigDecimal) row.get("mrpSales"), tcsRate);
        row.put("commissionTaxRate", rates.commissionTax()); row.put("commissionTax", feesTax);
        row.put("tcsRate", tcsRate); row.put("withholding", tcs);
        row.put("payable", ((BigDecimal) row.get("operatorDue")).subtract(feesTax).subtract(tcs).subtract((BigDecimal) row.get("gatewayCharges")));
        return row;
    }
    static BigDecimal percent(BigDecimal amount, BigDecimal rate) {
        return amount.multiply(rate).divide(BigDecimal.valueOf(100), 2, java.math.RoundingMode.HALF_UP);
    }

    @GetMapping("/settlement-drafts/{id}/lines")
    public List<Map<String,Object>> draftLines(@PathVariable Long id) {
        return jdbc.queryForList("""
            SELECT dl.order_id AS "orderId",o.order_number AS "orderNumber",dl.revision_id AS "revisionId",
              dl.eligible_sales AS "eligibleSales",dl.customer_tax AS "customerTax",dl.app_commission AS "appCommission",
              dl.space_commission AS "spaceCommission",dl.mrp_seller AS "mrpSeller",dl.mrp_sales AS "mrpSales",dl.mrp_tax AS "mrpTax",
              dl.mrp_share AS "mrpShare",dl.mrp_handling AS "mrpHandling",dl.operator_due AS "operatorDue",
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
