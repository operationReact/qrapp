package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.controller.SettlementController;
import com.broandbro.qrapp.time.BusinessTime;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.access.prepost.PreAuthorize;

@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class RazorpaySettlementDatabaseTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final long now = Instant.now().getEpochSecond();
    private final LocalDate today = BusinessTime.today();
    private JdbcTemplate root, db;
    private String schema;
    private RazorpayService razorpay;
    private RazorpaySettlementService settlements;

    @BeforeEach
    void setup() throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        schema = "settlement_test_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE SCHEMA " + schema);
        db = new JdbcTemplate(new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, "postgres", "queue_test"));
        db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY, name TEXT)");
        db.execute("CREATE TABLE orders(id BIGINT PRIMARY KEY, order_number TEXT, location_id BIGINT, payment_method TEXT, payment_status TEXT, razorpay_order_id TEXT, razorpay_payment_id TEXT, grand_total NUMERIC(10,2), created_at TIMESTAMP)");
        db.execute("CREATE TABLE wallet_transactions(provider_order_id TEXT, type TEXT, status TEXT, amount NUMERIC(19,2), created_at TIMESTAMPTZ)");
        db.execute(new String(new ClassPathResource("db/migration/V228__razorpay_settlements.sql").getInputStream().readAllBytes(), StandardCharsets.UTF_8));
        db.update("INSERT INTO locations VALUES (1, 'Tower One')");
        order(1, "order_1", "pay_1", "100.00", "PAID");
        order(2, "order_2", "pay_2", "50.00", "REFUNDED");
        order(3, "order_3", "pay_3", "75.00", "PAID"); // Not in a payout yet.
        db.update("INSERT INTO wallet_transactions VALUES ('order_w', 'CREDIT', 'SUCCESS', 200, now())");
        razorpay = mock(RazorpayService.class);
        when(razorpay.accountKeys()).thenReturn(List.of("new", "old"));
        settlements = new RazorpaySettlementService(db, razorpay);
    }

    @AfterEach
    void cleanup() { if (root != null && schema != null) root.execute("DROP SCHEMA " + schema + " CASCADE"); }

    private void order(long id, String order, String payment, String total, String status) {
        db.update("INSERT INTO orders VALUES (?, ?, 1, 'RAZORPAY', ?, ?, ?, ?, ?)", id, "BB-" + id, status, order, payment, new BigDecimal(total), java.sql.Timestamp.valueOf(BusinessTime.now()));
    }
    private JsonNode json(String text) throws Exception { return JSON.readTree(text.replace('\'', '"')); }
    private JsonNode payout(String id, long paise, String status) throws Exception {
        return json("{'id':'" + id + "','amount':" + paise + ",'status':'" + status + "','utr':'UTR1','created_at':" + now + "}");
    }
    private JsonNode line(String type, String id, String payment, String order, long amount, long fee, long tax) throws Exception {
        boolean in = "payment".equals(type);
        return json("{'settlement_id':'setl_1','type':'" + type + "','entity_id':'" + id + "','payment_id':" + (payment == null ? "null" : "'" + payment + "'") + ",'order_id':'" + order
                + "','amount':" + amount + ",'fee':" + fee + ",'tax':" + tax + ",'credit':" + (in ? amount - fee : 0) + ",'debit':" + (in ? 0 : amount) + ",'method':'upi','created_at':" + now + "}");
    }
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> list(String key) { return (List<Map<String, Object>>) settlements.overview(today, today).get(key); }
    @SuppressWarnings("unchecked")
    private Map<String, Object> onTheWay() { return (Map<String, Object>) settlements.overview(today, today).get("onTheWay"); }
    private static void money(String expected, Object actual) { assertEquals(0, new BigDecimal(expected).compareTo((BigDecimal) actual), () -> expected + " but was " + actual); }

    @Test
    void explainsAPayoutDownToTheOrder() throws Exception {
        money("375", onTheWay().get("amount"));
        assertTrue(settlements.received(payout("setl_1", 29174, "processed")));
        assertEquals(false, list("settlements").get(0).get("complete"));
        when(razorpay.settlements(eq("old"), any())).thenReturn(List.of(payout("setl_1", 29174, "processed")));
        // 100 + 50 + 200 collected, 8.26 kept by Razorpay (1.26 of it GST), 50 refunded: 291.74.
        when(razorpay.settlementLines("old", today)).thenReturn(List.of(line("payment", "pay_1", null, "order_1", 10000, 236, 36),
                line("payment", "pay_2", null, "order_2", 5000, 118, 18), line("payment", "pay_w", null, "order_w", 20000, 472, 72), line("refund", "rfnd_2", "pay_2", "order_2", 5000, 0, 0)));
        assertTrue(settlements.check());
        assertTrue(settlements.check(), "A second check changes nothing");

        var payout = list("settlements").get(0);
        assertEquals(1, list("settlements").size());
        assertEquals(true, payout.get("complete"));
        assertEquals(true, payout.get("oldAccount"));
        money("291.74", payout.get("amount"));
        money("350", payout.get("collected"));
        money("7", payout.get("charges"));
        money("1.26", payout.get("chargesGst"));
        money("50", payout.get("refunds"));
        money("0", payout.get("other"));
        assertEquals(3L, payout.get("payments"));

        var places = list("locations");
        assertEquals("Wallet top-ups", places.get(0).get("name"));
        money("195.28", places.get(0).get("settled"));
        assertEquals("Tower One", places.get(1).get("name"));
        money("96.46", places.get(1).get("settled"));
        money("75", onTheWay().get("amount"));

        var lines = settlements.lines("setl_1");
        assertEquals(4, lines.size());
        var refund = lines.stream().filter(row -> "refund".equals(row.get("type"))).findFirst().orElseThrow();
        assertEquals("BB-2", refund.get("orderNumber"));
        money("-50", refund.get("net"));
        assertEquals(true, lines.stream().filter(row -> "pay_w".equals(row.get("entityId"))).findFirst().orElseThrow().get("topUp"));
    }

    @Test
    void detailsThatDoNotAddUpAreNotCalledComplete() throws Exception {
        when(razorpay.settlements(eq("new"), any())).thenReturn(List.of(payout("setl_1", 9764, "processed")));
        when(razorpay.settlementLines("new", today)).thenReturn(List.of(line("payment", "pay_1", null, "order_1", 9000, 236, 36)));
        settlements.check();
        assertEquals(false, list("settlements").get(0).get("complete"));
        assertEquals(false, list("settlements").get(0).get("oldAccount"));
        settlements.check();
        verify(razorpay, times(1)).settlementLines("new", today); // Asked again only after an hour.
    }

    @Test
    void aLateStatusNeverUndoesAPayoutAndOneAccountDownDoesNotHideTheOther() throws Exception {
        settlements.received(payout("setl_1", 9764, "processed"));
        settlements.received(payout("setl_1", 9764, "created"));
        assertEquals("processed", list("settlements").get(0).get("status"));
        assertFalse(settlements.received(json("{'id':'x','amount':1}")));

        when(razorpay.settlements(eq("new"), any())).thenThrow(new IllegalStateException("status=500"));
        when(razorpay.settlements(eq("old"), any())).thenReturn(List.of(payout("setl_2", 100, "failed")));
        settlements.check();
        assertEquals(2, list("settlements").size());
        assertEquals(true, settlements.overview(today, today).get("problem"));
    }

    @Test
    void onlySuperAdminsCanSeeIt() {
        assertEquals("hasRole('SUPER_ADMIN')", SettlementController.class.getAnnotation(PreAuthorize.class).value());
    }
}
