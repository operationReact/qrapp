package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;
import com.broandbro.qrapp.service.OperatorGatewayReconciliationService;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class OperatorSettlementDatabaseTest extends OperatingModelDatabaseTest {
    private OperatorSettlementController finance;
    private Authentication auth;

    @BeforeEach void settlementSchema() throws Exception {
        db.execute("ALTER TABLE orders ADD COLUMN payment_method TEXT, ADD COLUMN razorpay_payment_id TEXT, ADD COLUMN razorpay_order_id TEXT");
        db.execute("ALTER TABLE order_refunds ADD COLUMN amount NUMERIC(19,2), ADD COLUMN status TEXT");
        try(var in=new ClassPathResource("db/migration/V177__operator_settlement_finalization.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        finance=new OperatorSettlementController(db,mock(OperatorGatewayReconciliationService.class));
        auth=mock(Authentication.class);
        when(auth.getName()).thenReturn("finance-fixture");
    }

    private BigDecimal amount(String value){return new BigDecimal(value);}
    private void assertAmount(String expected,Object actual){assertEquals(0,amount(expected).compareTo((BigDecimal)actual));}

    private void draft(int id,int orderId){
        order(orderId,"COMPLETED","PAID",false);
        db.update("UPDATE orders SET payment_method='WALLET' WHERE id=?",orderId);
        db.update("INSERT INTO operator_settlement_draft(id,operator_id,location_id,period_from,period_to,gateway_charges,commission_tax,withholding,reconciliation_reference,created_by) VALUES (?,1,1,current_date,current_date,0,0,0,'fixture','test')",id);
        db.update("INSERT INTO operator_settlement_draft_line(draft_id,order_id,revision_id,eligible_sales,customer_tax,app_commission,space_commission) SELECT ?,order_id,revision_id,eligible_sales,tax,8,5 FROM operating_order_commission_review WHERE order_id=?",id,orderId);
    }
    private OperatorSettlementController.Approval approval(){return new OperatorSettlementController.Approval(amount("0"),"finance-evidence",true);}
    private OperatorSettlementController.Evidence evidence(String ref,String value){return new OperatorSettlementController.Evidence(ref,amount(value));}

    @Test void approvalPayoutAndRefundRecoveryAreAuditableAndIdempotent() {
        agreement(1,8,5);
        draft(11,101);
        assertThrows(ResponseStatusException.class,()->finance.requestPayout(11,auth));
        assertThrows(ResponseStatusException.class,()->finance.approve(11,new OperatorSettlementController.Approval(amount("0"),"fixture",false),auth));
        assertAmount("87",finance.approve(11,approval(),auth).get("approvedAmount"));
        assertThrows(ResponseStatusException.class,()->finance.approve(11,approval(),auth));
        finance.requestPayout(11,auth);
        assertThrows(ResponseStatusException.class,()->finance.requestPayout(11,auth));
        assertThrows(ResponseStatusException.class,()->finance.recordPayout(11,evidence("bank-fixture","86"),auth));
        finance.recordPayout(11,evidence("bank-fixture","87"),auth);
        finance.confirmPayout(11,evidence("statement-fixture","87"),auth);
        assertThrows(ResponseStatusException.class,()->finance.revoke(11,evidence("fixture","0"),auth));
        assertThrows(ResponseStatusException.class,()->finance.confirmPayout(11,evidence("fixture","87"),auth));

        db.execute("INSERT INTO order_refunds(id,order_id,amount,status) VALUES (301,101,52.50,'SUCCEEDED')");
        draft(12,102);
        assertThrows(ResponseStatusException.class,()->finance.approve(12,approval(),auth));
        assertAmount("43.50",finance.adjust(301,new OperatorSettlementController.RefundEvidence(amount("2.50"),"credit-note-fixture",true),auth).get("deduction"));
        assertThrows(ResponseStatusException.class,()->finance.adjust(301,new OperatorSettlementController.RefundEvidence(amount("2.50"),"duplicate",true),auth));
        assertAmount("43.50",finance.approve(12,approval(),auth).get("approvedAmount"));
        assertEquals(12L,db.queryForObject("SELECT applied_draft_id FROM operator_refund_adjustment WHERE refund_id=301",Long.class));
        finance.revoke(12,evidence("revoke-fixture","0"),auth);
        assertNull(db.queryForObject("SELECT applied_draft_id FROM operator_refund_adjustment WHERE refund_id=301",Long.class));
        assertEquals("CONFIRMED",db.queryForObject("SELECT state FROM operator_payout WHERE draft_id=11",String.class));
        assertEquals(4,db.queryForObject("SELECT count(*) FROM operator_settlement_audit WHERE draft_id=11 AND action<>'REFUND_ADJUSTMENT'",Integer.class));
    }
    @Test void unmatchedGatewayOrChangedOrderCannotBeApproved(){
        agreement(1,8,5);draft(13,103);
        db.execute("UPDATE orders SET payment_method='RAZORPAY' WHERE id=103");
        assertThrows(ResponseStatusException.class,()->finance.approve(13,approval(),auth));
        db.execute("UPDATE orders SET payment_method='WALLET',refund_amount=1 WHERE id=103");
        assertThrows(ResponseStatusException.class,()->finance.approve(13,approval(),auth));
        assertNull(db.queryForObject("SELECT approved_amount FROM operator_settlement_draft WHERE id=13",BigDecimal.class));
    }
}
