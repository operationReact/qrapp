package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.*;

import com.broandbro.qrapp.config.RazorpayProperties;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** After a switch of Razorpay account, money taken by the previous account must still be found and refunded there. */
class RazorpayAccountsTest {
    private HttpServer server;
    private final Map<String, String> answers = new ConcurrentHashMap<>();
    private final List<String> calls = java.util.Collections.synchronizedList(new ArrayList<>());

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String login = new String(Base64.getDecoder().decode(exchange.getRequestHeaders().getFirst("Authorization").substring(6)), StandardCharsets.UTF_8);
            String call = login.split(":")[0] + " " + exchange.getRequestMethod() + " " + exchange.getRequestURI();
            calls.add(call);
            String answer = answers.getOrDefault(call, "400 {\"error\":{\"description\":\"The id provided does not exist\"}}");
            byte[] body = answer.substring(4).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(Integer.parseInt(answer.substring(0, 3)), body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stop() { server.stop(0); }

    private RazorpayService service(boolean previous) {
        RazorpayProperties properties = new RazorpayProperties();
        properties.setKey("new");
        properties.setSecret("new-secret");
        if (previous) {
            properties.setPreviousKey("old");
            properties.setPreviousSecret("old-secret");
        }
        return new RazorpayService(properties, new MockEnvironment(), "http://127.0.0.1:" + server.getAddress().getPort());
    }

    @Test
    void refundsGoToTheAccountThatTookThePayment() {
        answers.put("old GET /payments/pay_old", "200 {\"id\":\"pay_old\"}");
        answers.put("old POST /payments/pay_old/refund", "200 {\"id\":\"rfnd_old\"}");
        answers.put("new GET /payments/pay_new", "200 {\"id\":\"pay_new\"}");
        answers.put("new POST /payments/pay_new/refund", "200 {\"id\":\"rfnd_new\"}");
        assertEquals("rfnd_old", service(true).refundPayment("pay_old", 100, "k1"));
        assertEquals("rfnd_new", service(true).refundPayment("pay_new", 100, "k2"));
        assertFalse(calls.contains("new POST /payments/pay_old/refund"));
        assertFalse(calls.contains("old POST /payments/pay_new/refund"));
    }

    @Test
    void aRefusedRefundIsNeverTriedOnTheOtherAccount() {
        answers.put("new GET /payments/pay_new", "200 {\"id\":\"pay_new\"}");
        assertTrue(assertThrows(RazorpayService.RefundException.class, () -> service(true).refundPayment("pay_new", 100, "k")).isDefinite());
        assertTrue(calls.stream().noneMatch(call -> call.startsWith("old")));
    }

    @Test
    void anOutageIsNotTakenAsAnUnknownPayment() {
        answers.put("new GET /payments/pay_1", "500 {}");
        assertThrows(RazorpayService.RefundException.class, () -> service(true).refundPayment("pay_1", 100, "k"));
        assertTrue(calls.stream().noneMatch(call -> call.contains("POST")));
        answers.put("new GET /orders/order_1/payments", "500 {}");
        assertThrows(IllegalStateException.class, () -> service(true).orderPayments("order_1"));
    }

    @Test
    void ordersAreLookedUpInBothAccountsBeforeTheyCountAsUnpaid() {
        String paid = "200 {\"items\":[{\"id\":\"pay_old\",\"status\":\"captured\",\"amount\":100,\"amount_refunded\":0}]}";
        answers.put("old GET /orders/order_a/payments", paid);
        assertEquals("pay_old", service(true).orderPayments("order_a").get(0).id());
        answers.put("new GET /orders/order_b/payments", "200 {\"items\":[]}");
        answers.put("old GET /orders/order_b/payments", paid);
        assertEquals("pay_old", service(true).orderPayments("order_b").get(0).id());
        assertTrue(service(true).orderPayments("order_none").isEmpty());
    }

    @Test
    void aCheckoutOpenedBeforeTheSwitchIsStillTrusted() throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec("old-secret".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String signature = HexFormat.of().formatHex(mac.doFinal("order_1|pay_1".getBytes(StandardCharsets.UTF_8)));
        assertTrue(service(true).verifySignature("order_1", "pay_1", signature));
        assertFalse(service(false).verifySignature("order_1", "pay_1", signature));
        assertFalse(service(true).verifySignature("order_2", "pay_1", signature));
    }

    @Test
    void newOrdersUseOnlyTheAccountInUse() {
        answers.put("new POST /orders", "200 {\"id\":\"order_new\"}");
        assertEquals("order_new", service(true).createOrder(100L, "INR", "r"));
        assertEquals("new", service(true).getKeyId());
        assertEquals(List.of("new POST /orders"), calls);
    }

    @Test
    void readsEveryPageOfSettlements() {
        String item = "{\"id\":\"setl_1\"}";
        answers.put("old GET /settlements?from=10&count=100&skip=0", "200 {\"items\":[" + String.join(",", java.util.Collections.nCopies(100, item)) + "]}");
        answers.put("old GET /settlements?from=10&count=100&skip=100", "200 {\"items\":[" + item + "]}");
        assertEquals(101, service(true).settlements("old", Instant.ofEpochSecond(10)).size());
        assertEquals(List.of("new", "old"), service(true).accountKeys());
        assertEquals(List.of("new"), service(false).accountKeys());
    }
}
