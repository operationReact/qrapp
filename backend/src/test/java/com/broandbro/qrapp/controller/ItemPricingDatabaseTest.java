package com.broandbro.qrapp.controller;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.server.ResponseStatusException;

@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class ItemPricingDatabaseTest {
    JdbcTemplate root, db;
    String schema;
    final LocalDate day = LocalDate.of(2026, 12, 20);

    @BeforeEach void setup() throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        schema = "item_pricing_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE SCHEMA " + schema);
        db = new JdbcTemplate(new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, "postgres", "queue_test"));
        db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY, name TEXT, is_active BOOLEAN)");
        db.execute("CREATE TABLE users(id BIGINT PRIMARY KEY)");
        db.execute("CREATE TABLE orders(id BIGINT PRIMARY KEY, order_number TEXT, location_id BIGINT, created_at TIMESTAMP, status TEXT, payment_status TEXT, payment_method TEXT, pre_order BOOLEAN, grand_total NUMERIC(10,2), tax NUMERIC(10,2), refund_amount NUMERIC(10,2))");
        db.execute("CREATE TABLE order_refunds(id BIGINT PRIMARY KEY, order_id BIGINT)");
        db.execute("CREATE TABLE tax_profile(id BIGINT PRIMARY KEY, code TEXT, active BOOLEAN, gst_rate NUMERIC(7,4))");
        db.execute("CREATE TABLE menu_item(id BIGINT PRIMARY KEY, location_id BIGINT, name TEXT, estimated_cost NUMERIC(10,2), tax_profile_id BIGINT, is_deleted BOOLEAN DEFAULT false, product_type TEXT DEFAULT 'PREPARED_FOOD')");
        db.execute("CREATE TABLE order_item(id BIGSERIAL PRIMARY KEY, order_id BIGINT, item_id BIGINT, quantity INT, cost_price_snapshot NUMERIC(19,2), line_total NUMERIC(19,2), total_customer_price NUMERIC(19,2), total_tax NUMERIC(19,2))");
        db.execute("CREATE TABLE order_item_addon(order_item_id BIGINT, price_delta NUMERIC(10,2))");
        db.execute("CREATE TABLE operator_gateway_reconciliation(order_id BIGINT PRIMARY KEY, fee_including_tax NUMERIC(19,2))");
        db.execute("CREATE TABLE app_settings(key VARCHAR(128) PRIMARY KEY, value VARCHAR(1024) NOT NULL, description VARCHAR(512), updated_at TIMESTAMPTZ DEFAULT now())");
        for (String file : List.of("V178__food_court_operating_models.sql", "V207__item_pricing.sql", "V220__operator_fixed_payout.sql", "V226__operator_item_cost_snapshot.sql", "V229__item_share.sql", "V231__operator_removed.sql"))
            try (var in = new ClassPathResource("db/migration/" + file).getInputStream()) {
                db.execute(new String(in.readAllBytes(), StandardCharsets.UTF_8));
            }
        db.execute("CREATE TABLE operator_product_credit(order_item_id BIGINT PRIMARY KEY, share_percent NUMERIC(5,2), unit_amount NUMERIC(10,2))");
        db.execute("INSERT INTO locations VALUES (1,'Vendor court',true),(2,'Own court',true),(3,'New court',true)");
        db.execute("INSERT INTO tax_profile VALUES (1,'GST_5_INTRA',true,5),(2,'NO_GST',true,0),(3,'GST_18',true,18)");
        db.execute("INSERT INTO food_court_operator(id,legal_name,created_by) VALUES (1,'Spicy Kitchen','test')");
        db.execute("INSERT INTO location_operating_model_revision(location_id,operating_model,operator_id,platform_commission,space_commission,settlement_cycle,created_by) VALUES (1,'OPERATOR_MANAGED',1,7,10,'WEEKLY','test'),(2,'SELF_OPERATED',NULL,0,0,NULL,'test')");
        db.execute("INSERT INTO menu_item(id,location_id,name,estimated_cost,tax_profile_id,target_profit_percent) VALUES (11,1,'Sandwich',35,NULL,50),(12,1,'Tea',NULL,2,NULL),(21,2,'Sandwich',35,3,NULL)");
    }
    @AfterEach void cleanup() { if (root != null && schema != null) root.execute("DROP SCHEMA " + schema + " CASCADE"); }

    void order(long id, long location, String method, String total, String tax) {
        db.update("INSERT INTO orders VALUES (?,'O',?,?,'COMPLETED','PAID',?,false,CAST(? AS NUMERIC),CAST(? AS NUMERIC),0)",
                id, location, day.atTime(12, 0), method, total, tax);
    }
    void line(long order, long item, int quantity, String total) {
        db.update("INSERT INTO order_item(order_id,item_id,quantity,total_customer_price) VALUES (?,?,?,CAST(? AS NUMERIC))", order, item, quantity, total);
    }
    @SuppressWarnings("unchecked") List<Map<String, Object>> rows(String key) {
        return (List<Map<String, Object>>) ItemPricingController.earnings(db, day, day, null).get(key);
    }
    static void is(String expected, Map<String, Object> row, String key) {
        assertEquals(0, new BigDecimal(expected).compareTo((BigDecimal) row.get(key)), key + " was " + row.get(key));
    }

    @Test @SuppressWarnings("unchecked") void termsFollowTheLocationTypeAndTheTaxUsedAtCheckout() {
        var vendor = ItemPricingController.pricing(db, 1L);
        var terms = (Map<String, Object>) vendor.get("terms");
        assertEquals("OPERATOR_MANAGED", terms.get("operatingModel"));
        is("7", terms, "platformFee"); is("10", terms, "revenueShare"); is("1.99", terms, "gatewayFee"); is("0", terms, "commissionTax");
        var items = (List<Map<String, Object>>) vendor.get("items");
        is("5", items.get(0), "gstRate"); is("50", items.get(0), "targetProfitPercent");
        is("5", items.get(1), "gstRate");
        var own = ItemPricingController.pricing(db, 2L);
        assertEquals("SELF_OPERATED", ((Map<String, Object>) own.get("terms")).get("operatingModel"));
        // Bro & Bro is the operator wherever there is no other one, with the same share.
        for (long location : new long[]{2, 3}) { is("7", terms(location), "platformFee"); is("10", terms(location), "revenueShare"); assertEquals("Bro & Bro", terms(location).get("operatorName")); }
        is("18", ((List<Map<String, Object>>) own.get("items")).get(0), "gstRate");
        assertEquals("SELF_OPERATED", terms(3).get("operatingModel"));
    }

    @Test void vendorLocationSplitsEveryRupee() {
        order(1, 1, "RAZORPAY", "69", "3.29"); line(1, 11, 1, "69");
        var row = rows("locations").get(0);
        is("4.60", row, "platformFee"); is("6.57", row, "revenueShare"); is("1.62", row, "gateway");
        is("11.17", row, "broEarns"); is("52.92", row, "vendorReceives"); is("17.92", row, "vendorProfit");
        assertEquals(true, row.get("gatewayEstimated"));
        db.execute("INSERT INTO operator_gateway_reconciliation VALUES (1, 1.50)");
        row = rows("locations").get(0);
        is("1.50", row, "gateway"); is("53.04", row, "vendorReceives");
        assertEquals(false, row.get("gatewayEstimated"));
    }

    @Test void selfOperatedLocationKeepsTheProfitAndPaysNoFees() {
        order(1, 2, "PAY_AT_STALL", "69", "3.29"); line(1, 21, 1, "69");
        var row = rows("locations").get(0);
        is("0", row, "platformFee"); is("0", row, "gateway"); is("0", row, "vendorReceives"); is("30.71", row, "broEarns");
    }

    @Test void itemsShareTheirOrderAndMissingCostsAreCounted() {
        order(1, 1, "RAZORPAY", "90", "4.29"); line(1, 11, 1, "75"); line(1, 12, 3, "25");
        var items = rows("items");
        is("67.50", items.get(0), "sales"); is("22.50", items.get(1), "sales");
        assertEquals(3L, items.get(1).get("quantityWithoutCost"));
        assertEquals(1L, rows("locations").get(0).get("orders"));
        is("90", rows("locations").get(0), "sales");
    }

    @Test void aDishKeepsTheShareItWasSoldWith() {
        db.execute("UPDATE menu_item SET operator_credit = 52.50, bro_share_percent = 27 WHERE id = 11");
        order(1, 1, "RAZORPAY", "210", "10"); line(1, 11, 1, "105"); line(1, 12, 1, "105");
        db.execute("UPDATE menu_item SET bro_share_percent = 50 WHERE id = 11");
        var row = rows("locations").get(0); // ₹100 at 7 + 20, and ₹100 at the usual 7 + 10.
        is("14", row, "platformFee"); is("30", row, "revenueShare"); is("44", row, "broEarns");
        db.execute("UPDATE operator_item_credit SET bro_share_percent = 4");
        row = rows("locations").get(0);
        is("11", row, "platformFee"); is("10", row, "revenueShare");
    }

    @Test void anApprovedPayoutIsWhatTheOperatorGets() {
        db.execute("UPDATE menu_item SET operator_credit = 52.50 WHERE id = 11");
        order(1, 1, "RAZORPAY", "105", "5"); line(1, 11, 1, "105");
        var row = rows("locations").get(0); // ₹100 without GST, less ₹2.47 for the gateway: ₹52.50 is theirs and the rest is ours.
        is("52.50", row, "vendorReceives"); is("17.50", row, "vendorProfit"); is("45.03", row, "broEarns");
        // Our own product in the same order: they get their share, and its cost is ours.
        db.execute("INSERT INTO menu_item(id,location_id,name,product_type,estimated_cost) VALUES (13,1,'Pickle','RETAIL_PRODUCT',60)");
        order(3, 1, "PAY_AT_STALL", "210", "10"); line(3, 11, 1, "105"); line(3, 13, 1, "105");
        db.execute("INSERT INTO operator_product_credit SELECT id, 20, 8 FROM order_item WHERE order_id = 3 AND item_id = 13");
        db.execute("DELETE FROM orders WHERE id = 1");
        row = rows("locations").get(0);
        is("60.50", row, "vendorReceives"); is("25.50", row, "vendorProfit"); is("60", row, "ownProducts"); is("79.50", row, "broEarns"); is("7", row, "platformFee");
    }

    @Test void packedProductsAndDaysAreSplitOut() {
        db.execute("INSERT INTO menu_item(id,location_id,name,product_type) VALUES (13,1,'Cola','RETAIL_PRODUCT')");
        order(1, 1, "RAZORPAY", "145", "14.76"); line(1, 11, 1, "105"); line(1, 13, 1, "40");
        db.execute("UPDATE order_item SET total_tax = CASE item_id WHEN 13 THEN 9.76 ELSE 5 END");
        var row = rows("locations").get(0);
        is("40", row, "packedSales"); is("9.76", row, "packedGst"); is("14.76", row, "gst");
        // Without a tax of its own on record, a line takes its share of the order's.
        db.execute("UPDATE order_item SET total_tax = NULL");
        is("4.07", rows("locations").get(0), "packedGst");
        db.execute("UPDATE orders SET created_at = created_at - INTERVAL '1 day'");
        order(2, 2, "PAY_AT_STALL", "69", "3.29"); line(2, 21, 1, "69");
        @SuppressWarnings("unchecked") var days = (List<Map<String, Object>>) ItemPricingController.earnings(db, day.minusDays(1), day, null).get("days");
        assertEquals(List.of("2026-12-19", "2026-12-20"), days.stream().map(d -> d.get("day")).toList());
        is("0", days.get(1), "packedSales"); is("30.71", days.get(1), "broEarns");
    }

    @Test void unfinishedRefundedAndUnclassifiedOrdersAreNotGuessed() {
        order(1, 1, "RAZORPAY", "69", "3.29"); line(1, 11, 1, "69");
        db.execute("INSERT INTO order_refunds VALUES (1, 1)");
        order(2, 3, "RAZORPAY", "69", "3.29");
        assertEquals(1, ItemPricingController.earnings(db, day, day, null).get("ordersLeftOut"));
        var row = rows("locations").get(0);
        assertEquals("NOT_SET", row.get("operatingModel"));
        is("69", row, "sales"); assertNull(row.get("broEarns"));
        assertTrue(rows("locations").stream().noneMatch(r -> Long.valueOf(1).equals(r.get("locationId"))));
    }

    final org.springframework.security.core.Authentication owner = new org.springframework.security.authentication.TestingAuthenticationToken("owner", "");
    static ItemPricingController.Rates margin(String fee, String share) {
        return new ItemPricingController.Rates(new BigDecimal("1.99"), new BigDecimal("18"), new BigDecimal("18"), fee == null ? null : new BigDecimal(fee), share == null ? null : new BigDecimal(share));
    }
    @SuppressWarnings("unchecked") Map<String, Object> terms(long location) { return (Map<String, Object>) ItemPricingController.pricing(db, location).get("terms"); }
    long revisions(long location) { return db.queryForObject("SELECT count(*) FROM location_operating_model_revision WHERE location_id = ?", Long.class, location); }

    @Test void ourMarginIsOneSettingForEveryFoodCourtAnOperatorRuns() {
        var controller = new ItemPricingController(db, null, null, null);
        is("7", Map.of("fee", controller.readRates().platformFee()), "fee"); is("10", Map.of("share", controller.readRates().revenueShare()), "share");
        controller.saveRates(margin(null, null), owner); controller.saveRates(margin("7", "10"), owner);
        assertEquals(1, revisions(1), "Nothing new to record");
        controller.saveRates(margin("8", "12"), owner);
        is("8", terms(1), "platformFee"); is("12", terms(1), "revenueShare"); assertEquals("Spicy Kitchen", terms(1).get("operatorName"));
        assertEquals(2, revisions(1)); assertEquals(1, revisions(2)); assertEquals(0, revisions(3));
        is("8", terms(2), "platformFee"); is("12", terms(2), "revenueShare");
        for (var bad : List.of(margin("8", null), margin(null, "8"), margin("60", "41"), margin("-1", "10"), margin("7.001", "10")))
            assertThrows(ResponseStatusException.class, () -> controller.saveRates(bad, owner));

        // Giving a food court to an operator asks for no percentages.
        db.execute("CREATE TABLE operator_onboarding(id BIGINT, location_id BIGINT, status TEXT, user_id BIGINT, operator_id BIGINT)");
        db.execute("CREATE TABLE location_admin_staff(user_id BIGINT, location_id BIGINT, operator_id BIGINT)");
        db.execute("ALTER TABLE users ADD COLUMN role TEXT, ADD COLUMN active BOOLEAN, ADD COLUMN token TEXT, ADD COLUMN default_location_id BIGINT");
        db.execute("CREATE TABLE user_location_access(user_id BIGINT, location_id BIGINT, role TEXT, active BOOLEAN, UNIQUE(user_id, location_id))");
        db.execute("CREATE TABLE IF NOT EXISTS food_court_operator_user(user_id BIGINT, operator_id BIGINT, active BOOLEAN)");
        var models = new OperatingModelController(db, null, null);
        models.configure(3L, new OperatingModelController.ModelRequest("OPERATOR_MANAGED", 1L, null, null, "WEEKLY", null), owner);
        is("8", terms(3), "platformFee"); is("12", terms(3), "revenueShare");
        Long latest = db.queryForObject("SELECT max(id) FROM location_operating_model_revision WHERE location_id = 3", Long.class);
        models.configure(3L, new OperatingModelController.ModelRequest("SELF_OPERATED", null, null, null, null, latest), owner);
        is("8", terms(3), "platformFee"); assertEquals("Bro & Bro", terms(3).get("operatorName"), "Back to the default operator, with the same share");
        assertThrows(ResponseStatusException.class, () -> models.createOperator(new OperatingModelController.OperatorRequest(" bro & bro ", null, null), owner), "The default operator is built in");
    }

    @Test void ratesAreCheckedAndSaved() {
        var controller = new ItemPricingController(db, null, null, null);
        var saved = controller.saveRates(new ItemPricingController.Rates(new BigDecimal("2"), new BigDecimal("18"), new BigDecimal("18"), null, null), owner);
        assertEquals(0, new BigDecimal("2").compareTo(saved.gatewayFee()));
        order(1, 1, "RAZORPAY", "69", "3.29"); line(1, 11, 1, "69");
        is("2.01", rows("locations").get(0), "commissionTax");
        for (String bad : List.of("-1", "20.01", "1.999"))
            assertThrows(ResponseStatusException.class, () -> controller.saveRates(new ItemPricingController.Rates(new BigDecimal(bad), BigDecimal.ONE, BigDecimal.ONE, null, null), owner));
        assertThrows(ResponseStatusException.class, () -> controller.earnings(day, day.minusDays(1), null));
    }
}
