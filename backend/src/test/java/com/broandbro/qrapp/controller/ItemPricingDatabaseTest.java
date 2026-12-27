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
        db.execute("CREATE TABLE operator_gateway_reconciliation(order_id BIGINT PRIMARY KEY, fee_including_tax NUMERIC(19,2))");
        db.execute("CREATE TABLE app_settings(key VARCHAR(128) PRIMARY KEY, value VARCHAR(1024) NOT NULL, description VARCHAR(512), updated_at TIMESTAMPTZ DEFAULT now())");
        for (String file : List.of("V178__food_court_operating_models.sql", "V210__mrp_revenue_share.sql", "V207__item_pricing.sql"))
            try (var in = new ClassPathResource("db/migration/" + file).getInputStream()) {
                db.execute(new String(in.readAllBytes(), StandardCharsets.UTF_8));
            }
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
        is("0", (Map<String, Object>) own.get("terms"), "platformFee");
        is("18", ((List<Map<String, Object>>) own.get("items")).get(0), "gstRate");
        assertNull(((Map<String, Object>) ItemPricingController.pricing(db, 3L).get("terms")).get("operatingModel"));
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

    void mrpTerms(String seller, String percent) {
        db.update("INSERT INTO location_operating_model_revision(location_id,operating_model,operator_id,platform_commission,space_commission,settlement_cycle,created_by,mrp_seller,mrp_commission) VALUES (1,'OPERATOR_MANAGED',1,7,10,'WEEKLY','test',?,CAST(? AS NUMERIC))", seller, percent);
        db.execute("INSERT INTO menu_item(id,location_id,name,product_type,estimated_cost) VALUES (13,1,'Cola','RETAIL_PRODUCT',24)");
        order(1, 1, "PAY_AT_STALL", "145", "16.43"); line(1, 11, 1, "105"); line(1, 13, 1, "40");
        db.execute("UPDATE order_item SET total_tax = CASE item_id WHEN 13 THEN 11.43 ELSE 5 END");
    }

    @Test void anOperatorsPackedProductsPayTheirOwnShare() {
        mrpTerms("OPERATOR", "5");
        var row = rows("locations").get(0);
        // Food: 17% of 100. Cola: 5% of 28.57, and its GST is the operator's to pay.
        is("7", row, "platformFee"); is("10", row, "revenueShare"); is("1.43", row, "mrpShare"); is("18.43", row, "broEarns");
        is("11.43", row, "operatorPackedGst"); is("110.14", row, "vendorReceives"); is("51.14", row, "vendorProfit");
        var cola = rows("items").stream().filter(i -> "Cola".equals(i.get("itemName"))).findFirst().orElseThrow();
        is("0", cola, "platformFee"); is("1.43", cola, "mrpShare"); is("11.43", cola, "gst");
    }

    @Test void ourPackedStockAtAnOperatorsCounterEarnsForUs() {
        mrpTerms("COMPANY", "5");
        var row = rows("locations").get(0);
        // Operator: 100 - 17 + 1.43 for selling our cola. Us: 17 in fees, plus 28.57 - 1.43 - 24 on the cola.
        is("1.43", row, "mrpHandling"); is("0", row, "operatorPackedGst"); is("84.43", row, "vendorReceives"); is("49.43", row, "vendorProfit"); is("20.14", row, "broEarns");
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

    @Test void ratesAreCheckedAndSaved() {
        var controller = new ItemPricingController(db, null, null);
        var saved = controller.saveRates(new ItemPricingController.Rates(new BigDecimal("2"), new BigDecimal("18"), new BigDecimal("18")));
        assertEquals(0, new BigDecimal("2").compareTo(saved.gatewayFee()));
        order(1, 1, "RAZORPAY", "69", "3.29"); line(1, 11, 1, "69");
        is("2.01", rows("locations").get(0), "commissionTax");
        for (String bad : List.of("-1", "20.01", "1.999"))
            assertThrows(ResponseStatusException.class, () -> controller.saveRates(new ItemPricingController.Rates(new BigDecimal(bad), BigDecimal.ONE, BigDecimal.ONE)));
        assertThrows(ResponseStatusException.class, () -> controller.earnings(day, day.minusDays(1), null));
    }
}
