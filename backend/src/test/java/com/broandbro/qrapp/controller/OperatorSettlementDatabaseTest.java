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
        db.execute("ALTER TABLE orders ADD COLUMN payment_method TEXT, ADD COLUMN razorpay_payment_id TEXT, ADD COLUMN razorpay_order_id TEXT, ADD COLUMN coupon_discount NUMERIC(10,2)");
        db.execute("ALTER TABLE order_refunds ADD COLUMN amount NUMERIC(19,2), ADD COLUMN status TEXT");
        try(var in=new ClassPathResource("db/migration/V179__operator_settlement_finalization.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        for(String migration:java.util.List.of("V180__operator_invitation_onboarding.sql","V182__operator_payout_bank_details.sql")){
            try(var in=new ClassPathResource("db/migration/"+migration).getInputStream()){
                db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
            }
        }
        db.execute("CREATE TABLE menu_item(id BIGINT PRIMARY KEY, product_type TEXT DEFAULT 'PREPARED_FOOD', product_id BIGINT, location_id BIGINT DEFAULT 1, estimated_cost NUMERIC(10,2))");
        db.execute("CREATE TABLE app_settings(key TEXT PRIMARY KEY, value TEXT)");
        db.execute("CREATE TABLE order_item(id BIGSERIAL PRIMARY KEY, order_id BIGINT, item_id BIGINT, quantity INT)");
        db.execute("CREATE TABLE order_item_addon(order_item_id BIGINT, price_delta NUMERIC(10,2))");
        try(var in=new ClassPathResource("db/migration/V220__operator_fixed_payout.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        db.execute("CREATE TABLE IF NOT EXISTS tax_profile(id BIGINT PRIMARY KEY, gst_rate NUMERIC(7,4))");
        db.execute("CREATE TABLE product_master(id BIGINT PRIMARY KEY, name TEXT, brand TEXT, variant_identity TEXT, image_url TEXT, is_active BOOLEAN DEFAULT true, tax_profile_id BIGINT)");
        db.execute("CREATE TABLE location_product(id BIGINT PRIMARY KEY, product_id BIGINT, location_id BIGINT, mrp NUMERIC(19,2), cost_price NUMERIC(19,2), is_visible BOOLEAN DEFAULT true)");
        try(var in=new ClassPathResource("db/migration/V222__operator_share_per_product.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V225__offers_never_reduce_operator_pay.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V226__operator_item_cost_snapshot.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        db.update("INSERT INTO operator_onboarding(id,location_id,invited_business,contact_name,email,phone,status,invite_expires_at,operator_id,created_by) VALUES (99,1,'Fixture','Contact','fixture@example.invalid','0000000000','ACTIVE',now(),1,'test')");
        db.update("INSERT INTO operator_onboarding_bank(onboarding_id,account_holder,bank_name,account_number,ifsc) VALUES (99,'Fixture','Fixture Bank','000000123456','TEST0123456')");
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
        assertThrows(ResponseStatusException.class,()->finance.requestPayout(11,auth));
        db.update("UPDATE operator_onboarding_bank SET verified_at=now(),verified_by='fixture',verification_reference='fixture' WHERE onboarding_id=99");
        db.update("UPDATE operator_onboarding SET location_id=2 WHERE id=99"); // Their one bank account also pays for another food court.
        finance.requestPayout(11,auth);
        assertEquals("3456",db.queryForObject("SELECT beneficiary_last4 FROM operator_payout WHERE draft_id=11",String.class));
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

    private long create(int gateway,int tax){
        var request=new OperatingModelController.DraftRequest(1L,1L,java.time.LocalDate.now(),java.time.LocalDate.now(),amount(""+gateway),amount(""+tax),amount("0"),"fixture");
        return ((Number)new OperatingModelController(db,null,null).createDraft(request,auth).get("id")).longValue();
    }
    private void sold(int order,int item,int quantity){db.update("INSERT INTO order_item(order_id,item_id,quantity) VALUES (?,?,?)",order,item,quantity);}

    @Test void anApprovedItemPaysItsCostAndProfitWithNothingTakenOut(){
        agreement(1,8,5);
        db.execute("INSERT INTO menu_item(id,operator_credit) VALUES (1,30),(2,NULL)");
        db.execute("INSERT INTO menu_item(id,product_type) VALUES (3,'RETAIL_PRODUCT')");
        order(201,"COMPLETED","PAID",false);sold(201,1,2);sold(201,3,1);
        db.execute("UPDATE orders SET payment_method='WALLET'");
        db.execute("UPDATE menu_item SET operator_credit=99 WHERE id=1"); // A later change never alters an order already placed.
        long id=create(4,3);
        assertAmount("60",finance.approve(id,approval(),auth).get("approvedAmount"));
        assertAmount("0",db.queryForObject("SELECT approved_gateway_charges FROM operator_settlement_draft WHERE id=?",BigDecimal.class,id));
    }
    @Test void ordersWithoutAnApprovedPayoutKeepTheirPercentages(){
        agreement(1,8,5);
        db.execute("INSERT INTO menu_item(id,operator_credit) VALUES (1,30),(2,NULL)");
        order(211,"COMPLETED","PAID",false);sold(211,2,1); // never approved: 100 - 13 = 87
        order(212,"COMPLETED","PAID",false);sold(212,1,1);sold(212,2,1); // part approved: 87
        order(213,"COMPLETED","PAID",false);sold(213,1,1); // approved: 30
        order(214,"COMPLETED","PAID",false);sold(214,1,1); // approved, with a paid add-on: 87
        db.execute("INSERT INTO order_item_addon SELECT id,10 FROM order_item WHERE order_id=214");
        db.execute("UPDATE orders SET payment_method='WALLET'");
        assertAmount("284",finance.approve(create(4,3),approval(),auth).get("approvedAmount")); // 87*3 + 30 - 4 - 3
    }
    /** The customer paid Rs 105 with GST after Rs 21 off. Rs 126 is Rs 120 before GST, and 87% of that is Rs 104.40. */
    @Test void anOfferNeverReducesWhatTheOperatorReceives(){
        agreement(1,8,5);
        db.execute("INSERT INTO menu_item(id,operator_credit) VALUES (1,30),(2,NULL)");
        order(241,"COMPLETED","PAID",false);sold(241,2,1); // by percentages
        order(242,"COMPLETED","PAID",false);sold(242,1,1); // approved: 30 whatever the offer
        db.execute("UPDATE orders SET payment_method='WALLET',coupon_discount=21");
        assertAmount("134.40",finance.approve(create(0,0),approval(),auth).get("approvedAmount"));
    }
    /** Rs 105 with 5% GST is Rs 100; it cost Rs 60, so the profit is Rs 40. */
    private void product(int id,String percent){
        db.update("INSERT INTO product_master(id,name) VALUES (?,'Ours')",id);
        db.update("INSERT INTO location_product(id,product_id,location_id,mrp,cost_price,operator_share_percent) VALUES (?,?,1,105,60,CAST(? AS numeric))",id,id,percent);
        db.update("INSERT INTO menu_item(id,product_type,product_id) VALUES (?,'RETAIL_PRODUCT',?)",id,id);
    }
    @Test void ourOwnProductsPayTheOperatorTheShareShownWhenSold(){
        agreement(1,8,5);
        db.execute("INSERT INTO menu_item(id,operator_credit) VALUES (1,30)");
        product(50,"25");product(51,"0");product(52,null);
        order(221,"COMPLETED","PAID",false);sold(221,50,2); // 25% of 40, twice: 20
        order(222,"COMPLETED","PAID",false);sold(222,1,1);sold(222,50,1);sold(222,51,1); // 30 + 10 + 0
        order(223,"COMPLETED","PAID",false);sold(223,51,1); // nothing shared: 0, not a percentage of the sale
        db.execute("UPDATE orders SET payment_method='WALLET'");
        db.execute("UPDATE location_product SET operator_share_percent=50 WHERE id=50"); // only later sales
        assertAmount("60",finance.approve(create(4,3),approval(),auth).get("approvedAmount"));
        assertEquals(java.util.List.of(new BigDecimal("10.00"),new BigDecimal("20.00")),db.queryForList("SELECT unit_amount FROM operator_product_share_log WHERE location_product_id=50 ORDER BY id",BigDecimal.class));
        db.execute("UPDATE location_product SET is_visible=false WHERE id=50");
        assertEquals(2,db.queryForObject("SELECT count(*) FROM operator_product_share_log WHERE location_product_id=50",Integer.class),"Only a changed share is logged");
        db.execute("UPDATE location_product SET cost_price=200 WHERE id=50");
        assertAmount("0",db.queryForObject("SELECT operator_product_share(50)",BigDecimal.class));
    }
    @Test void theOperatorSeesTheirShareAndWhatItEarned(){
        agreement(1,8,5);product(50,"25");product(52,null);
        order(231,"COMPLETED","PAID",false);sold(231,50,3);
        order(232,"ORDER_PLACED","PAID",false);sold(232,50,5); // not finished, not earned
        db.execute("UPDATE location_product SET operator_share_percent=50 WHERE id=50");
        var users=mock(com.broandbro.qrapp.service.UserService.class);
        when(users.findByPhone(any())).thenReturn(java.util.Optional.of(new com.broandbro.qrapp.entity.User()));
        var page=new OperatorExtraIncomeController(db,users,mock(com.broandbro.qrapp.service.LocationAccessService.class)).read(1L,auth);
        @SuppressWarnings("unchecked") var products=(java.util.List<java.util.Map<String,Object>>)page.get("products");
        assertEquals(2,products.size());
        var ours=products.get(0);
        assertAmount("20",ours.get("amount"));assertAmount("10",ours.get("before"));assertAmount("40",ours.get("profit"));assertAmount("30",ours.get("earned"));
        assertNull(products.get(1).get("sharePercent"));
    }
    /** Dishes: 3 at 30, of which 20 is the cost. Our product: 2 at 10. Never approved: 100 - 13 = 87, less Rs 2.47 for paying online. */
    @Test void theDashboardShowsWhatTheStatementWillPay(){
        agreement(1,8,5);
        db.execute("INSERT INTO menu_item(id,operator_credit,estimated_cost) VALUES (1,30,20),(2,NULL,40)");
        product(50,"25");
        order(251,"COMPLETED","PAID",false);sold(251,1,2);sold(251,50,2);
        order(252,"COMPLETED","PAID",false);sold(252,1,1);
        order(253,"COMPLETED","PAID",false);sold(253,2,1);
        order(254,"ORDER_PLACED","PAID",false);sold(254,1,9); // not finished, not earned
        db.execute("UPDATE orders SET payment_method=CASE WHEN id=253 THEN 'RAZORPAY' ELSE 'WALLET' END");
        db.execute("UPDATE menu_item SET estimated_cost=29 WHERE id=1"); // only later sales
        var users=mock(com.broandbro.qrapp.service.UserService.class);
        when(users.findByPhone(any())).thenReturn(java.util.Optional.of(new com.broandbro.qrapp.entity.User()));
        var page=new OperatorExtraIncomeController(db,users,mock(com.broandbro.qrapp.service.LocationAccessService.class));
        var today=db.queryForObject("SELECT now()::date",java.time.LocalDate.class);
        var seen=page.earnings(1L,today,today,auth);
        assertAmount("194.53",seen.get("payout"));assertAmount("90",seen.get("dishAmount"));assertAmount("60",seen.get("dishCost"));assertAmount("30",seen.get("dishProfit"));
        assertAmount("20",seen.get("productShare"));assertAmount("84.53",seen.get("otherAmount"));
        assertEquals(java.util.List.of(3L,3L,2L,1L),java.util.stream.Stream.of("orders","dishesSold","productsSold","otherOrders").map(key->((Number)seen.get(key)).longValue()).toList());
        assertEquals(1,((java.util.List<?>)seen.get("days")).size());
        var before=page.earnings(1L,today.minusDays(9),today.minusDays(8),auth);
        assertAmount("0",before.get("payout"));assertEquals(0L,((Number)before.get("orders")).longValue());
        assertThrows(ResponseStatusException.class,()->page.earnings(1L,today,today.minusDays(1),auth));
    }
}
