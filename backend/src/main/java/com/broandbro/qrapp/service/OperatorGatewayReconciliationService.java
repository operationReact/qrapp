package com.broandbro.qrapp.service;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class OperatorGatewayReconciliationService {
    private final JdbcTemplate jdbc;
    private final RazorpayService gateway;
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(OperatorGatewayReconciliationService.class);
    public OperatorGatewayReconciliationService(JdbcTemplate jdbc, RazorpayService gateway) {this.jdbc=jdbc;this.gateway=gateway;}

    @Scheduled(fixedDelayString="${operator.reconciliation.delay-ms:300000}",initialDelayString="${operator.reconciliation.initial-delay-ms:60000}")
    public void reconcileScheduled() {
        if (!gateway.isEnabled()) return;
        try { reconcile(null); } catch(RuntimeException ex) { log.warn("Operator gateway reconciliation deferred: {}",ex.getClass().getSimpleName()); }
    }

    public Map<String,Object> reconcile(Long draftId) {
        if (!gateway.isEnabled()) return Map.of("checked",0,"matched",0,"unavailable",true);
        // Bounded read-only calls. Recent failed attempts cool down via the separate attempt table.
        List<Map<String,Object>> rows=jdbc.queryForList("""
            SELECT DISTINCT o.id, o.razorpay_payment_id, o.razorpay_order_id, o.grand_total
            FROM orders o JOIN operator_settlement_draft_line dl ON dl.order_id=o.id AND NOT dl.voided
            JOIN operator_settlement_draft d ON d.id=dl.draft_id AND d.voided_at IS NULL AND d.approved_at IS NULL
            LEFT JOIN operator_gateway_reconciliation g ON g.order_id=o.id
            LEFT JOIN operator_gateway_reconciliation_attempt a ON a.order_id=o.id
            WHERE o.payment_method='RAZORPAY' AND o.razorpay_payment_id IS NOT NULL
              AND (CAST(? AS BIGINT) IS NULL OR d.id=?)
              AND (g.checked_at IS NULL OR g.checked_at<now()-interval '12 hours')
              AND (a.attempted_at IS NULL OR a.attempted_at<now()-interval '5 minutes')
            ORDER BY o.id LIMIT 5
            """,draftId,draftId);
        int matched=0;
        for(var r:rows) {
            Long id=((Number)r.get("id")).longValue();
            int claimed=jdbc.update("""
                INSERT INTO operator_gateway_reconciliation_attempt(order_id,attempted_at,outcome) VALUES (?,now(),'CHECKING')
                ON CONFLICT(order_id) DO UPDATE SET attempted_at=now(),outcome='CHECKING'
                WHERE operator_gateway_reconciliation_attempt.attempted_at<now()-interval '5 minutes'
                """,id);
            if(claimed==0)continue;
            String outcome="UNAVAILABLE";
            try {
                var p=gateway.fetchCapturedPayment((String)r.get("razorpay_payment_id"));
                if(!p.orderId().equals(r.get("razorpay_order_id")) || !(r.get("grand_total") instanceof BigDecimal total) || p.amount().compareTo(total)!=0) {
                    outcome="MISMATCH";
                    jdbc.update("DELETE FROM operator_gateway_reconciliation WHERE order_id=?",id);
                } else {
                    jdbc.update("""
                        INSERT INTO operator_gateway_reconciliation(order_id,payment_id,gateway_order_id,captured_amount,fee_including_tax,fee_tax,refunded_amount)
                        VALUES (?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET payment_id=excluded.payment_id,
                        gateway_order_id=excluded.gateway_order_id,captured_amount=excluded.captured_amount,
                        fee_including_tax=excluded.fee_including_tax,fee_tax=excluded.fee_tax,refunded_amount=excluded.refunded_amount,checked_at=now()
                        """,id,p.paymentId(),p.orderId(),p.amount(),p.feeIncludingTax(),p.feeTax(),p.refundedAmount());
                    outcome="MATCHED";matched++;
                }
            } catch(RuntimeException ex) { log.warn("Payment reconciliation unavailable for internal order {}",id); }
            jdbc.update("UPDATE operator_gateway_reconciliation_attempt SET outcome=? WHERE order_id=?",outcome,id);
        }
        return Map.of("checked",rows.size(),"matched",matched,"unavailable",false);
    }
}
