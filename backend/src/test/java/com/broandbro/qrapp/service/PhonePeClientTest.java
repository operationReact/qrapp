package com.broandbro.qrapp.service;

import com.broandbro.qrapp.config.PhonePeProperties;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PhonePeClientTest {
    private record Reply(int status, String body) {
    }

    private HttpServer server;
    private String base;
    private final Deque<Reply> replies = new ArrayDeque<>();
    private final List<String> requests = new ArrayList<>();
    private int tokens;
    private int tokenStatus = 200;

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            Reply reply;
            if (exchange.getRequestURI().getPath().endsWith("/v1/oauth/token")) {
                tokens++;
                requests.add("TOKEN " + body);
                reply = new Reply(tokenStatus, "{\"access_token\":\"t" + tokens + "\",\"expires_at\":"
                        + (Instant.now().getEpochSecond() + 3600) + ",\"token_type\":\"O-Bearer\"}");
            } else {
                requests.add(exchange.getRequestMethod() + " " + exchange.getRequestURI() + " "
                        + exchange.getRequestHeaders().getFirst("Authorization") + " " + body);
                reply = replies.pop();
            }
            byte[] bytes = reply.body().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(reply.status(), bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        base = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private static PhonePeProperties properties(String environment) {
        PhonePeProperties p = new PhonePeProperties();
        p.setClientId("client");
        p.setClientSecret("secret");
        p.setClientVersion("1");
        p.setEnvironment(environment);
        p.setWebhookUsername("bro");
        p.setWebhookPassword("pass1234");
        return p;
    }

    private PhonePeClient client() {
        return new PhonePeClient(properties("SANDBOX"), false, base, base);
    }

    @Test
    void createsACheckoutAndReusesTheToken() {
        replies.add(new Reply(200, "{\"orderId\":\"OMO1\",\"state\":\"PENDING\",\"redirectUrl\":\"https://mercury.phonepe.com/x\"}"));
        replies.add(new Reply(200, "{\"orderId\":\"OMO1\",\"state\":\"PENDING\",\"amount\":15000,\"paymentDetails\":[]}"));
        PhonePeClient client = client();

        assertThat(client.createCheckout("BBO-1", 15000, "https://broandbro.in/payment-return?ref=BBO-1", 900).redirectUrl())
                .isEqualTo("https://mercury.phonepe.com/x");
        assertThat(client.paymentStatus("BBO-1").state()).isEqualTo("PENDING");

        assertThat(tokens).isEqualTo(1);
        assertThat(requests.get(0)).contains("client_id=client", "client_version=1", "grant_type=client_credentials");
        assertThat(requests.get(1)).startsWith("POST /checkout/v2/pay O-Bearer t1")
                .contains("\"merchantOrderId\":\"BBO-1\"", "\"amount\":15000", "\"expireAfter\":900",
                        "\"type\":\"PG_CHECKOUT\"", "\"redirectUrl\":\"https://broandbro.in/payment-return?ref=BBO-1\"");
        assertThat(requests.get(2)).startsWith("GET /checkout/v2/order/BBO-1/status?details=false O-Bearer t1");
    }

    @Test
    void readsTheOutcomeFromTheRootOfTheResponse() {
        replies.add(new Reply(200, "{\"orderId\":\"OMO1\",\"state\":\"COMPLETED\",\"amount\":15000,\"newField\":1,"
                + "\"paymentDetails\":[{\"transactionId\":\"OM9\",\"paymentMode\":\"UPI_INTENT\",\"state\":\"COMPLETED\"}]}"));
        PhonePeClient.PaymentStatus status = client().paymentStatus("BBO-1");
        assertThat(status.state()).isEqualTo("COMPLETED");
        assertThat(status.amountPaise()).isEqualTo(15000);
        assertThat(status.transactionId()).isEqualTo("OM9");
    }

    @Test
    void anExpiredTokenIsRenewedOnce() {
        replies.add(new Reply(401, "{\"code\":\"UNAUTHORIZED\"}"));
        replies.add(new Reply(200, "{\"state\":\"PENDING\",\"amount\":100}"));
        assertThat(client().paymentStatus("BBO-1").state()).isEqualTo("PENDING");
        assertThat(tokens).isEqualTo(2);
        assertThat(requests.get(3)).contains("O-Bearer t2");
    }

    @Test
    void refundRejectionIsDefiniteButOutagesAndLoginFailuresAreNot() {
        PhonePeClient client = client();
        replies.add(new Reply(400, "{\"code\":\"BAD_REQUEST\"}"));
        assertThatThrownBy(() -> client.refund("order-1-cancel", "BBO-1", 15000))
                .isInstanceOfSatisfying(RazorpayService.RefundException.class, e -> assertThat(e.isDefinite()).isTrue());
        replies.add(new Reply(500, "{\"code\":\"INTERNAL_SERVER_ERROR\"}"));
        assertThatThrownBy(() -> client.refund("order-1-cancel", "BBO-1", 15000))
                .isInstanceOfSatisfying(RazorpayService.RefundException.class, e -> assertThat(e.isDefinite()).isFalse());
        tokenStatus = 401;
        assertThatThrownBy(() -> client().refund("order-1-cancel", "BBO-1", 15000))
                .isInstanceOfSatisfying(RazorpayService.RefundException.class, e -> assertThat(e.isDefinite()).isFalse());
    }

    @Test
    void anUnknownRefundIsEmptyButAnOutageIsNotTreatedAsUnknown() {
        PhonePeClient client = client();
        replies.add(new Reply(404, "{\"code\":\"REFUND_NOT_FOUND\"}"));
        assertThat(client.refundStatus("order-1-cancel")).isEmpty();
        replies.add(new Reply(503, "{}"));
        assertThatThrownBy(() -> client.refundStatus("order-1-cancel")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void staysOffWithoutCredentialsAndRefusesSandboxInProduction() {
        assertThat(new PhonePeClient(new PhonePeProperties(), true, base, base).isEnabled()).isFalse();
        assertThat(new PhonePeClient(properties("SANDBOX"), true, base, base).isEnabled()).isFalse();
        assertThat(new PhonePeClient(properties("prodution"), true, base, base).isEnabled()).isFalse();
        assertThat(new PhonePeClient(properties("PRODUCTION"), true, base, base).isEnabled()).isTrue();
    }

    @Test
    void webhookAuthorizationIsTheSha256OfUsernameAndPassword() throws Exception {
        String expected = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                .digest("bro:pass1234".getBytes(StandardCharsets.UTF_8)));
        assertThat(client().isValidWebhookAuthorization(expected)).isTrue();
        assertThat(client().isValidWebhookAuthorization(expected.replace(expected.charAt(0), 'z'))).isFalse();
        assertThat(client().isValidWebhookAuthorization(null)).isFalse();
        PhonePeProperties none = properties("SANDBOX");
        none.setWebhookPassword("");
        assertThat(new PhonePeClient(none, false, base, base).isValidWebhookAuthorization(expected)).isFalse();
    }
}
