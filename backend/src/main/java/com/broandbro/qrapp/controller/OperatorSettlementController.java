package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import com.broandbro.qrapp.service.OperatorGatewayReconciliationService;

@RestController
@RequestMapping("/api/admin/operator-finance")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class OperatorSettlementController {
    private final JdbcTemplate db;
    private final OperatorGatewayReconciliationService reconciliation;
    public OperatorSettlementController(JdbcTemplate db, OperatorGatewayReconciliationService reconciliation) {this.db=db;this.reconciliation=reconciliation;}

    public record Approval(BigDecimal collectionAdjustment,String reference,boolean collectionsReconciled) {}
    public record Evidence(String reference,BigDecimal amount) {}
    public record RefundEvidence(BigDecimal taxReversal,String reference,boolean platformFundedRefund) {}
    private static ResponseStatusException conflict(String code){return new ResponseStatusException(HttpStatus.CONFLICT,code);}
    private static String reference(String value){
        if(value==null||value.isBlank()||value.trim().length()>200)throw conflict("reconciliation_reference_required");
        return value.trim();
    }
    private static BigDecimal money(BigDecimal value){
        if(value==null||value.signum()<0||value.stripTrailingZeros().scale()>2||value.compareTo(new BigDecimal("99999999999999999.99"))>0)throw conflict("invalid_amount");
        return value.setScale(2);
    }
    private static BigDecimal decimal(Map<String,Object> row,String key){return (BigDecimal)row.get(key);}
    private static long number(Map<String,Object> row,String key){return ((Number)row.get(key)).longValue();}
    private Map<String,Object> lock(long id){
        // Serialize financial actions for the same operator/location, including refund allocations.
        var row=db.queryForList("SELECT location_id FROM operator_settlement_draft WHERE id=?",id);
        if(row.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND,"draft_not_found");
        db.queryForList("SELECT id FROM locations WHERE id=? FOR UPDATE",number(row.get(0),"location_id"));
        return db.queryForMap("SELECT * FROM operator_settlement_draft WHERE id=? FOR UPDATE",id);
    }
    private void audit(long id,String action,String actor,String ref){
        db.update("INSERT INTO operator_settlement_audit(draft_id,action,actor,reference) VALUES (?,?,?,?)",id,action,actor,ref);
    }
    private static final String DRIFT="""
        SELECT count(*) FROM operator_settlement_draft_line dl
        LEFT JOIN operating_order_commission_review r ON r.order_id=dl.order_id
        WHERE dl.draft_id=? AND NOT dl.voided AND
          (r.eligible_sales IS DISTINCT FROM dl.eligible_sales OR r.tax IS DISTINCT FROM dl.customer_tax)
        """;
    private void assertFresh(long id) {
        // Lock order rows before checking the frozen financial snapshots.
        db.queryForList("SELECT o.id FROM orders o JOIN operator_settlement_draft_line dl ON dl.order_id=o.id WHERE dl.draft_id=? ORDER BY o.id FOR UPDATE OF o",id);
        if(db.queryForObject(DRIFT,Integer.class,id)>0)throw conflict("order_changed_reconcile_before_payment");
    }
    private Map<String,Object> gatewayTotals(long id){
        return db.queryForMap("""
            SELECT count(*) FILTER(WHERE o.payment_method='RAZORPAY') AS "gatewayOrders",
              count(*) FILTER(WHERE o.payment_method='RAZORPAY' AND g.payment_id=o.razorpay_payment_id
                AND g.gateway_order_id=o.razorpay_order_id AND g.captured_amount=o.grand_total AND g.refunded_amount=0
                AND g.checked_at>=now()-interval '12 hours' AND a.outcome='MATCHED') AS "matchedOrders",
              coalesce(sum(round(g.fee_including_tax*(1-CASE WHEN dl.mrp_seller='COMPANY' AND o.grand_total>0
                THEN (dl.mrp_sales+dl.mrp_tax)/o.grand_total ELSE 0 END),2)) FILTER(WHERE o.payment_method='RAZORPAY'),0) AS "gatewayFees",
              count(*) FILTER(WHERE o.payment_method IS DISTINCT FROM 'RAZORPAY') AS "otherOrders"
            FROM operator_settlement_draft_line dl JOIN orders o ON o.id=dl.order_id
            LEFT JOIN operator_gateway_reconciliation g ON g.order_id=o.id
            LEFT JOIN operator_gateway_reconciliation_attempt a ON a.order_id=o.id
            WHERE dl.draft_id=? AND NOT dl.voided
            """,id);
    }
    @GetMapping("/drafts/{id}")
    public Map<String,Object> detail(@PathVariable long id){
        var result=new java.util.LinkedHashMap<String,Object>();
        result.put("gateway",gatewayTotals(id));
        result.put("beneficiary",db.queryForList("""
            SELECT a.id AS "onboardingId",b.account_holder AS "accountHolder",b.bank_name AS "bankName",right(b.account_number,4) AS "bankLast4",b.ifsc,b.verified_at AS "verifiedAt"
            FROM operator_settlement_draft d JOIN operator_onboarding a ON a.operator_id=d.operator_id AND a.location_id=d.location_id AND a.status='ACTIVE'
            JOIN operator_onboarding_bank b ON b.onboarding_id=a.id WHERE d.id=?
            """,id));
        result.put("payout",db.queryForList("SELECT id,amount,state,bank_reference AS \"bankReference\",requested_at AS \"requestedAt\",recorded_at AS \"recordedAt\",confirmed_at AS \"confirmedAt\" FROM operator_payout WHERE draft_id=?",id));
        result.put("audit",db.queryForList("SELECT action,actor,reference,created_at AS \"createdAt\" FROM operator_settlement_audit WHERE draft_id=? ORDER BY id DESC",id));
        return result;
    }
    @PostMapping("/drafts/{id}/reconcile")
    public Map<String,Object> reconcile(@PathVariable long id){return reconciliation.reconcile(id);}

    @PostMapping("/drafts/{id}/approve")
    @Transactional
    public Map<String,Object> approve(@PathVariable long id,@RequestBody Approval request,Authentication auth){
        var d=lock(id);
        if(d.get("voided_at")!=null||d.get("approved_at")!=null)throw conflict("draft_not_approvable");
        if(!request.collectionsReconciled())throw conflict("confirm_bank_and_collection_reconciliation");
        String ref=reference(request.reference());
        BigDecimal collection=money(request.collectionAdjustment());
        assertFresh(id);
        var totals=gatewayTotals(id);
        if(number(totals,"gatewayOrders")!=number(totals,"matchedOrders"))throw conflict("gateway_reconciliation_incomplete");
        BigDecimal fees=decimal(totals,"gatewayFees");
        // Direct gateway charges are verified; any additional deductions on mixed payment
        // methods must be supported by the finance reconciliation evidence.
        BigDecimal declared=decimal(d,"gateway_charges");
        if(number(totals,"otherOrders")==0) declared=fees;
        else if(declared.compareTo(fees)<0)throw conflict("declared_fees_below_verified_gateway_fees");
        long operator=number(d,"operator_id"),location=number(d,"location_id");
        if(db.queryForObject("""
            SELECT count(*) FROM order_refunds rf JOIN operator_settlement_draft_line dl ON dl.order_id=rf.order_id
            JOIN operator_settlement_draft src ON src.id=dl.draft_id
            JOIN operator_payout p ON p.draft_id=src.id AND p.state='CONFIRMED'
            LEFT JOIN operator_refund_adjustment a ON a.refund_id=rf.id
            WHERE src.operator_id=? AND src.location_id=? AND NOT dl.voided AND rf.status='SUCCEEDED' AND a.refund_id IS NULL
            """,Integer.class,operator,location)>0)throw conflict("confirmed_refund_adjustment_required");
        BigDecimal base=db.queryForObject("SELECT coalesce(sum(operator_due),0) FROM operator_settlement_draft_line WHERE draft_id=? AND NOT voided",BigDecimal.class,id);
        BigDecimal payable=base.subtract(declared).subtract(decimal(d,"commission_tax")).subtract(decimal(d,"withholding")).subtract(collection);
        if(payable.signum()<0)throw conflict("negative_payable_requires_finance_review");
        BigDecimal deduction=BigDecimal.ZERO;
        for(var adj:db.queryForList("""
            SELECT a.refund_id,a.deduction FROM operator_refund_adjustment a JOIN operator_settlement_draft src ON src.id=a.source_draft_id
            WHERE src.operator_id=? AND src.location_id=? AND a.applied_draft_id IS NULL ORDER BY a.refund_id FOR UPDATE OF a
            """,operator,location)){
            BigDecimal next=decimal(adj,"deduction");
            if(deduction.add(next).compareTo(payable)>0)throw conflict("refund_debt_exceeds_available_settlement");
            db.update("UPDATE operator_refund_adjustment SET applied_draft_id=? WHERE refund_id=?",id,number(adj,"refund_id"));
            deduction=deduction.add(next);
        }
        payable=payable.subtract(deduction);
        db.update("UPDATE operator_settlement_draft SET approved_at=now(),approved_by=?,approved_amount=?,approval_reference=?,refund_deduction=?,collection_adjustment=?,approved_gateway_charges=? WHERE id=?",auth.getName(),payable,ref,deduction,collection,declared,id);
        audit(id,"APPROVED",auth.getName(),ref);
        return Map.of("approvedAmount",payable,"refundDeduction",deduction);
    }

    @PostMapping("/drafts/{id}/request-payout")
    @Transactional
    public Map<String,Object> requestPayout(@PathVariable long id,Authentication auth){
        var d=lock(id);
        if(d.get("approved_at")==null||d.get("voided_at")!=null)throw conflict("approval_required");
        assertFresh(id);
        var existing=db.queryForList("SELECT state FROM operator_payout WHERE draft_id=?",id);
        if(!existing.isEmpty())throw conflict("payout_already_exists");
        var beneficiaries=db.queryForList("""
            SELECT right(b.account_number,4) AS last4,b.ifsc FROM operator_onboarding a
            JOIN operator_onboarding_bank b ON b.onboarding_id=a.id
            WHERE a.operator_id=? AND a.location_id=? AND a.status='ACTIVE' AND b.verified_at IS NOT NULL
            """,number(d,"operator_id"),number(d,"location_id"));
        if(beneficiaries.size()!=1)throw conflict("verified_payout_bank_account_required");
        var bank=beneficiaries.get(0);
        db.update("INSERT INTO operator_payout(draft_id,amount,state,requested_by,beneficiary_last4,beneficiary_ifsc) VALUES (?,?,'REQUESTED',?,?,?)",id,d.get("approved_amount"),auth.getName(),bank.get("last4"),bank.get("ifsc"));
        audit(id,"PAYOUT_REQUESTED",auth.getName(),null);
        return Map.of("state","REQUESTED");
    }
    @PostMapping("/drafts/{id}/record-payout")
    @Transactional
    public Map<String,Object> recordPayout(@PathVariable long id,@RequestBody Evidence request,Authentication auth){
        var d=lock(id);
        if(d.get("approved_at")==null||d.get("voided_at")!=null)throw conflict("approval_required");
        // The external transfer may already have happened; record verified evidence even if a refund arose afterwards.
        String ref=reference(request.reference());
        if(money(request.amount()).compareTo(decimal(d,"approved_amount"))!=0)throw conflict("payout_amount_mismatch");
        int changed=db.update("UPDATE operator_payout SET state='RECORDED',bank_reference=?,recorded_by=?,recorded_at=now() WHERE draft_id=? AND state='REQUESTED'",ref,auth.getName(),id);
        if(changed!=1)throw conflict("payout_not_requested");
        audit(id,"PAYOUT_RECORDED",auth.getName(),ref);
        return Map.of("state","RECORDED");
    }
    @PostMapping("/drafts/{id}/confirm-payout")
    @Transactional
    public Map<String,Object> confirmPayout(@PathVariable long id,@RequestBody Evidence request,Authentication auth){
        var d=lock(id);
        String ref=reference(request.reference());
        if(d.get("approved_amount")==null||money(request.amount()).compareTo(decimal(d,"approved_amount"))!=0)throw conflict("payout_amount_mismatch");
        // External funds may already have moved. Confirm their evidence, not a fresh order state.
        int changed=db.update("UPDATE operator_payout SET state='CONFIRMED',confirmed_by=?,confirmed_at=now(),evidence_reference=? WHERE draft_id=? AND state='RECORDED'",auth.getName(),ref,id);
        if(changed!=1)throw conflict("payout_not_recorded");
        audit(id,"PAYOUT_CONFIRMED",auth.getName(),ref);
        return Map.of("state","CONFIRMED");
    }
    @PostMapping("/drafts/{id}/revoke")
    @Transactional
    public Map<String,Object> revoke(@PathVariable long id,@RequestBody Evidence request,Authentication auth){
        var d=lock(id);String ref=reference(request.reference());
        if(d.get("approved_at")==null||d.get("voided_at")!=null)throw conflict("approval_required");
        if(db.queryForObject("SELECT count(*) FROM operator_payout WHERE draft_id=? AND state IN ('RECORDED','CONFIRMED','REQUESTED')",Integer.class,id)>0)
            throw conflict("payout_exists_reconcile_externally");
        db.update("UPDATE operator_refund_adjustment SET applied_draft_id=NULL WHERE applied_draft_id=?",id);
        db.update("UPDATE operator_settlement_draft SET voided_at=now(),voided_by=? WHERE id=?",auth.getName(),id);
        db.update("UPDATE operator_settlement_draft_line SET voided=true WHERE draft_id=?",id);
        audit(id,"APPROVAL_REVOKED",auth.getName(),ref);
        return Map.of("voided",true);
    }
    @PostMapping("/drafts/{id}/cancel-request")
    @Transactional
    public Map<String,Object> cancelRequest(@PathVariable long id,@RequestBody Evidence request,Authentication auth){
        lock(id);String ref=reference(request.reference());
        int changed=db.update("UPDATE operator_payout SET state='CANCELLED',evidence_reference=? WHERE draft_id=? AND state='REQUESTED'",ref,id);
        if(changed!=1)throw conflict("only_unexecuted_requests_can_cancel");
        audit(id,"PAYOUT_CANCELLED",auth.getName(),ref);
        return Map.of("state","CANCELLED");
    }

    @GetMapping("/refunds")
    public List<Map<String,Object>> refunds(){
        return db.queryForList("""
            SELECT rf.id AS "refundId",rf.amount AS "refundAmount",rf.status,dl.draft_id AS "draftId",
              dl.order_id AS "orderId",l.name AS "locationName",op.legal_name AS "operatorName",
              dl.customer_tax AS "originalTax",a.tax_reversal AS "taxReversal",a.deduction,a.applied_draft_id AS "appliedDraftId"
            FROM order_refunds rf JOIN operator_settlement_draft_line dl ON dl.order_id=rf.order_id AND NOT dl.voided
            JOIN operator_settlement_draft d ON d.id=dl.draft_id
            JOIN operator_payout p ON p.draft_id=d.id AND p.state='CONFIRMED'
            JOIN locations l ON l.id=d.location_id JOIN food_court_operator op ON op.id=d.operator_id
            LEFT JOIN operator_refund_adjustment a ON a.refund_id=rf.id
            WHERE rf.status='SUCCEEDED' ORDER BY rf.id DESC LIMIT 200
            """);
    }
    @PostMapping("/refunds/{refundId}/adjust")
    @Transactional
    public Map<String,Object> adjust(@PathVariable long refundId,@RequestBody RefundEvidence request,Authentication auth){
        if(!request.platformFundedRefund())throw conflict("confirm_platform_funded_refund");
        var source=db.queryForList("""
            SELECT dl.draft_id FROM order_refunds rf JOIN operator_settlement_draft_line dl ON dl.order_id=rf.order_id AND NOT dl.voided
            JOIN operator_payout p ON p.draft_id=dl.draft_id AND p.state='CONFIRMED' WHERE rf.id=? AND rf.status='SUCCEEDED'
            """,refundId);
        if(source.size()!=1)throw conflict("confirmed_paid_refund_required");
        long id=number(source.get(0),"draft_id");lock(id);
        if(db.queryForObject("SELECT count(*) FROM operator_refund_adjustment WHERE refund_id=?",Integer.class,refundId)>0)throw conflict("refund_already_adjusted");
        var r=db.queryForMap("""
            SELECT rf.amount,dl.order_id,dl.eligible_sales,dl.customer_tax,dl.app_commission,dl.space_commission,dl.mrp_seller,dl.mrp_sales,dl.operator_due
            FROM order_refunds rf JOIN operator_settlement_draft_line dl ON dl.order_id=rf.order_id AND dl.draft_id=?
            WHERE rf.id=? AND rf.status='SUCCEEDED' FOR UPDATE OF rf
            """,id,refundId);
        var prior=db.queryForMap("""
            SELECT coalesce(sum(sales_reversal),0) AS sales,coalesce(sum(tax_reversal),0) AS tax,
              coalesce(sum(app_credit),0) AS app,coalesce(sum(space_credit),0) AS space,
              coalesce(sum(deduction),0) AS deduction
            FROM operator_refund_adjustment WHERE source_draft_id=? AND order_id=?
            """,id,number(r,"order_id"));
        BigDecimal amount=decimal(r,"amount"),tax=money(request.taxReversal()),sales=amount.subtract(tax);
        BigDecimal original=decimal(r,"eligible_sales"),cumulative=decimal(prior,"sales").add(sales);
        if(sales.signum()<0||cumulative.compareTo(original)>0||decimal(prior,"tax").add(tax).compareTo(decimal(r,"customer_tax"))>0)throw conflict("refund_exceeds_original_sales_or_tax");
        BigDecimal app=credit(decimal(r,"app_commission"),original,cumulative,decimal(prior,"app"));
        BigDecimal space=credit(decimal(r,"space_commission"),original,cumulative,decimal(prior,"space"));
        // Packed products carry their own share and GST, so the operator gives back the same part of what they were paid.
        boolean packed=r.get("mrp_seller")!=null&&decimal(r,"mrp_sales").signum()>0;
        BigDecimal deduction=packed?credit(decimal(r,"operator_due"),original,cumulative,decimal(prior,"deduction")):sales.subtract(app).subtract(space);
        if(deduction.signum()<0)throw conflict("rounding_adjustment_requires_review");
        String ref=reference(request.reference());
        db.update("""
            INSERT INTO operator_refund_adjustment(refund_id,source_draft_id,order_id,refund_amount,tax_reversal,sales_reversal,app_credit,space_credit,deduction,evidence_reference,created_by)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)
            """,refundId,id,number(r,"order_id"),amount,tax,sales,app,space,deduction,ref,auth.getName());
        audit(id,"REFUND_ADJUSTMENT",auth.getName(),ref);
        return Map.of("deduction",deduction,"appCredit",app,"spaceCredit",space);
    }
    static BigDecimal credit(BigDecimal originalCommission,BigDecimal originalSales,BigDecimal cumulativeSales,BigDecimal priorCredit){
        if(originalSales.signum()==0)return BigDecimal.ZERO.setScale(2);
        return originalCommission.multiply(cumulativeSales).divide(originalSales,2,RoundingMode.HALF_UP).subtract(priorCredit);
    }
}
