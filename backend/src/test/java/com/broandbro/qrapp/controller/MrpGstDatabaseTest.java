package com.broandbro.qrapp.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.service.OperatorGatewayReconciliationService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

/** 24 colas at MRP ₹40, bought at ₹34: the worked example given to the owner, for each way a location can be run. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class MrpGstDatabaseTest extends OperatingModelDatabaseTest {
    private MrpGstController mrp;
    private OperatingModelController models;
    private Authentication auth;
    private LocalDate today;

    @BeforeEach void mrpSchema() throws Exception {
        db.execute("ALTER TABLE orders ADD COLUMN payment_method TEXT, ADD COLUMN razorpay_payment_id TEXT, ADD COLUMN razorpay_order_id TEXT");
        db.execute("ALTER TABLE order_refunds ADD COLUMN amount NUMERIC(19,2), ADD COLUMN status TEXT");
        db.execute("CREATE TABLE app_settings(key VARCHAR(128) PRIMARY KEY, value VARCHAR(1024) NOT NULL, description VARCHAR(512), updated_at TIMESTAMPTZ DEFAULT now())");
        db.execute("CREATE TABLE tax_profile(id BIGSERIAL PRIMARY KEY, code TEXT UNIQUE, name TEXT, tax_type TEXT, gst_rate NUMERIC(7,4), cgst_rate NUMERIC(7,4), sgst_rate NUMERIC(7,4), igst_rate NUMERIC(7,4), active BOOLEAN, effective_from DATE, itc_eligible BOOLEAN)");
        db.execute("INSERT INTO tax_profile(code,name,gst_rate,active) VALUES ('NO_GST','None',0,true),('GST_5_INTRA','5%',5,true)");
        db.execute("CREATE TABLE product_master(id BIGINT PRIMARY KEY, name TEXT, brand TEXT, variant_identity TEXT, image_url TEXT, hsn_sac TEXT, tax_profile_id BIGINT, is_active BOOLEAN, updated_at TIMESTAMPTZ)");
        db.execute("CREATE TABLE location_product(id BIGINT PRIMARY KEY, product_id BIGINT, location_id BIGINT, mrp NUMERIC(19,2), category_name TEXT)");
        db.execute("CREATE TABLE invoice_configurations(id BIGINT PRIMARY KEY, gstin TEXT)");
        for (String file : List.of("V179__operator_settlement_finalization.sql", "V180__operator_invitation_onboarding.sql", "V183__food_court_operating_expenses.sql",
                "V193__expense_bills.sql", "V211__mrp_gst_rates.sql", "V212__mrp_stock_bills.sql")) migration(file);
        db.execute("INSERT INTO app_settings(key,value) VALUES ('pricing_commission_tax_percent','18')");
        db.execute("INSERT INTO product_master VALUES (7,'Cola','Brand','300 ml',NULL,NULL,NULL,true,now())");
        db.execute("INSERT INTO location_product VALUES (70,7,1,40,'Cool drinks'),(71,7,2,40,'Cool drinks')");
        db.execute("INSERT INTO menu_item(id,location_id,name,product_type,product_id) VALUES (1,1,'Dosa','PREPARED_FOOD',NULL),(2,1,'Cola','RETAIL_PRODUCT',7),(3,2,'Cola','RETAIL_PRODUCT',7)");
        db.execute("INSERT INTO invoice_configurations VALUES (1,'36ABCDE1234F1Z5')");
        db.execute("INSERT INTO users VALUES (1)");
        mrp = new MrpGstController(db);
        models = new OperatingModelController(db, null, null);
        auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("owner");
        today = db.queryForObject("SELECT current_date", LocalDate.class);
        db.execute("INSERT INTO location_operating_model_revision(location_id,operating_model,platform_commission,space_commission,created_by) VALUES (2,'SELF_OPERATED',0,0,'test')");
    }

    private Long revision(int location) { return db.queryForObject("SELECT max(id) FROM location_operating_model_revision WHERE location_id=?", Long.class, location); }
    private void order(long id, int location, String method, String food, String cola) {
        BigDecimal f = new BigDecimal(food), c = new BigDecimal(cola);
        BigDecimal foodTax = tax(f, "1.05"), colaTax = tax(c, "1.40");
        db.update("INSERT INTO orders(id,order_number,location_id,created_at,status,payment_status,pre_order,grand_total,tax,refund_amount,payment_method) VALUES (?,'O',?,now(),'COMPLETED','PAID',false,?,?,0,?)",
                id, location, f.add(c), foodTax.add(colaTax), method);
        if (f.signum() > 0) db.update("INSERT INTO order_item(order_id,item_id,quantity,total_customer_price,total_tax,gst_rate) VALUES (?,1,1,?,?,5)", id, f, foodTax);
        if (c.signum() > 0) db.update("INSERT INTO order_item(order_id,item_id,quantity,total_customer_price,total_tax,gst_rate) VALUES (?,?,24,?,?,40)", id, location == 1 ? 2 : 3, c, colaTax);
    }
    private static BigDecimal tax(BigDecimal price, String divisor) {
        return price.subtract(price.divide(new BigDecimal(divisor), 2, java.math.RoundingMode.HALF_UP));
    }
    private static void is(String expected, Map<String, Object> row, String key) {
        assertEquals(0, new BigDecimal(expected).compareTo(new BigDecimal(row.get(key).toString())), key + " was " + row.get(key));
    }
    private void bill(String tax, boolean credit) {
        db.update("INSERT INTO food_court_operating_expense(id,location_id,expense_date,category,amount,description,created_by) VALUES (?,2,current_date,'MRP_STOCK',816,'Cola',1)", credit ? 1 : 2);
        db.update("INSERT INTO expense_bill(location_id,status,file_name,content_type,file_bytes,file_hash,uploaded_by,category,bill_date,total_amount,tax_amount,gst_credit,expense_id) VALUES (2,'APPROVED','b','image/jpeg','x',repeat(?,64),1,'MRP_STOCK',current_date,816,CAST(? AS NUMERIC),?,?)",
                credit ? "a" : "b", tax, credit, credit ? 1 : 2);
    }
    @SuppressWarnings("unchecked") private static List<Map<String, Object>> list(Map<String, Object> map, String key) { return (List<Map<String, Object>>) map.get(key); }

    @Test void anOperatorsColaIsSettledToTheLastPaisa() {
        agreement(1, 7, 10);
        assertEquals("operator_gstin_required", assertThrows(ResponseStatusException.class,
                () -> mrp.saveTerms(1L, new MrpGstController.Terms("OPERATOR", new BigDecimal("5"), revision(1)), auth)).getReason());
        mrp.saveOperator(1L, new MrpGstController.OperatorGst("36aaaaa1111a1z1", "Kukatpally, Hyderabad"));
        mrp.saveTerms(1L, new MrpGstController.Terms("OPERATOR", new BigDecimal("5"), revision(1)), auth);
        order(1, 1, "RAZORPAY", "0", "960");
        var preview = models.preview(1L, 1L, today, today);
        is("685.71", preview, "mrpSales"); is("274.29", preview, "mrpTax"); is("34.29", preview, "mrpShare");
        is("6.17", preview, "commissionTax"); is("3.43", preview, "withholding"); is("22.54", preview, "gatewayCharges"); is("893.57", preview, "payable");
        long draft = ((Number) models.createDraft(new OperatingModelController.DraftRequest(1L, 1L, today, today, new BigDecimal("22.54"),
                new BigDecimal("6.17"), new BigDecimal("3.43"), "test"), auth).get("id")).longValue();
        is("893.57", models.drafts().get(0), "reviewAmount");
        is("925.71", models.draftLines(draft).get(0), "operatorDue");
        db.execute("UPDATE orders SET payment_method='WALLET'");
        is("893.57", new OperatorSettlementController(db, mock(OperatorGatewayReconciliationService.class))
                .approve(draft, new OperatorSettlementController.Approval(BigDecimal.ZERO, "test", true), auth), "approvedAmount");
        is("0", models.preview(1L, 1L, today, today), "orders");
        var row = list(mrp.report(today, today), "operators").get(0);
        is("685.71", row, "sales"); is("3.43", row, "tcs"); is("6.17", row, "shareTax");
        is("0", mrp.report(today, today), "toPay");
    }

    @Test void aFullRefundTakesBackExactlyWhatTheOperatorWasPaid() {
        agreement(1, 7, 10);
        mrp.saveOperator(1L, new MrpGstController.OperatorGst("36AAAAA1111A1Z1", "Kukatpally"));
        mrp.saveTerms(1L, new MrpGstController.Terms("OPERATOR", new BigDecimal("5"), revision(1)), auth);
        order(1, 1, "WALLET", "105", "40");
        long draft = ((Number) models.createDraft(new OperatingModelController.DraftRequest(1L, 1L, today, today, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, "test"), auth).get("id")).longValue();
        db.update("INSERT INTO operator_payout(draft_id,amount,state,requested_by) VALUES (?,121.57,'CONFIRMED','t')", draft);
        db.execute("INSERT INTO order_refunds(id,order_id,amount,status) VALUES (9,1,145,'SUCCEEDED')");
        // 100 - 17 for the food, 28.57 - 1.43 + 11.43 for the cola.
        is("121.57", new OperatorSettlementController(db, mock(OperatorGatewayReconciliationService.class))
                .adjust(9, new OperatorSettlementController.RefundEvidence(new BigDecimal("16.43"), "note", true), auth), "deduction");
    }

    @Test void atOurOwnCounterThePurchaseGstComesOffTheSaleGst() {
        order(1, 2, "RAZORPAY", "0", "960");
        bill("233.14", true); bill("50.00", false);
        var report = mrp.report(today, today);
        is("274.29", report, "collected"); is("233.14", report, "credit"); is("41.15", report, "toPay");
        assertEquals(2, list(report, "bills").size());
        is("40", list(report, "ownRates").get(0), "rate"); is("24", list(report, "ownRates").get(0), "quantity");
        assertEquals("self_operated_has_no_mrp_share", assertThrows(ResponseStatusException.class,
                () -> mrp.saveTerms(2L, new MrpGstController.Terms("COMPANY", new BigDecimal("5"), revision(2)), auth)).getReason());
    }

    @Test void ourColaAtAnOperatorsCounterPaysOnlyAFeeToTheOperator() {
        agreement(1, 7, 10);
        mrp.saveTerms(1L, new MrpGstController.Terms("COMPANY", new BigDecimal("5"), revision(1)), auth);
        order(1, 1, "RAZORPAY", "105", "960");
        var preview = models.preview(1L, 1L, today, today);
        // 100 - 7 - 10 + 34.29. The payment fee is only for the 105 of food.
        is("117.29", preview, "operatorDue"); is("0", preview, "withholding"); is("2.47", preview, "gatewayCharges");
        is("274.29", mrp.report(today, today), "collected");
    }

    @Test void termsNeedAFreshPageSurviveOtherEditsAndDoNotPassToANewOperator() {
        agreement(1, 7, 10);
        Long before = revision(1);
        mrp.saveTerms(1L, new MrpGstController.Terms("COMPANY", new BigDecimal("4.5"), before), auth);
        assertThrows(ResponseStatusException.class, () -> mrp.saveTerms(1L, new MrpGstController.Terms("COMPANY", BigDecimal.ONE, before), auth));
        for (String bad : List.of("-1", "100.01", "1.234")) assertThrows(ResponseStatusException.class,
                () -> mrp.saveTerms(1L, new MrpGstController.Terms("COMPANY", new BigDecimal(bad), revision(1)), auth));
        change(1L, "8");
        is("4.5", db.queryForMap("SELECT mrp_commission FROM location_operating_model_revision WHERE id=?", revision(1)), "mrp_commission");
        change(2L, "8");
        assertNull(db.queryForObject("SELECT mrp_seller FROM location_operating_model_revision WHERE id=?", String.class, revision(1)));
        order(1, 1, "WALLET", "0", "40");
        assertEquals(1L, ((Map<?, ?>) mrp.report(today, today).get("notCounted")).get("termsNotSet"));
    }
    private void change(Long operator, String fee) {
        db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT, ADD COLUMN IF NOT EXISTS active BOOLEAN, ADD COLUMN IF NOT EXISTS token TEXT");
        db.execute("CREATE TABLE IF NOT EXISTS user_location_access(user_id BIGINT,location_id BIGINT,role TEXT,active BOOLEAN)");
        models.configure(1L, new OperatingModelController.ModelRequest("OPERATOR_MANAGED", operator, new BigDecimal(fee), BigDecimal.TEN, "WEEKLY", revision(1)), auth);
    }

    @Test void aProductsRateReachesTheMenuAtEveryLocation() {
        Long forty = db.queryForObject("SELECT id FROM tax_profile WHERE code='GST_40_INTRA'", Long.class);
        assertEquals(true, list(mrp.setup(), "products").get(0).get("missing"));
        mrp.saveProducts(new MrpGstController.ProductGst(List.of(7L), forty, "2202 10"));
        var product = list(mrp.setup(), "products").get(0);
        assertEquals(false, product.get("missing")); assertEquals("220210", product.get("hsnSac")); is("40", product, "gstRate");
        assertEquals(2, db.queryForObject("SELECT count(*) FROM menu_item WHERE tax_profile_id=? AND hsn_sac='220210'", Integer.class, forty));
        assertThrows(ResponseStatusException.class, () -> mrp.saveProducts(new MrpGstController.ProductGst(List.of(7L), forty, "22")));
        assertThrows(ResponseStatusException.class, () -> mrp.saveProducts(new MrpGstController.ProductGst(List.of(7L), 1L, "2202")));
        assertEquals(4, mrp.rates().size());
        assertEquals("36ABCDE1234F1Z5", mrp.setup().get("companyGstin"));
        assertEquals(0, new BigDecimal("1").compareTo(mrp.saveTcs(new MrpGstController.Tcs(BigDecimal.ONE)).tcsPercent()));
    }
}
