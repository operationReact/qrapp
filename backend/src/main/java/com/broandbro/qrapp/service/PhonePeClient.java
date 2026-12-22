package com.broandbro.qrapp.service;

import com.broandbro.qrapp.config.PhonePeProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestTemplate;

import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * PhonePe Standard Checkout v2 REST client. Amounts are in paise.
 * Never logs credentials, tokens, checkout URLs or customer instrument details.
 */
@Service
public class PhonePeClient {
    private static final Logger log = LoggerFactory.getLogger(PhonePeClient.class);

    private static final String SANDBOX = "https://api-preprod.phonepe.com/apis/pg-sandbox";
    private static final String PRODUCTION = "https://api.phonepe.com/apis/pg";
    private static final String PRODUCTION_AUTH = "https://api.phonepe.com/apis/identity-manager";
    /** Refresh the token this long before PhonePe expires it. */
    private static final long TOKEN_MARGIN_SECONDS = 120;

    public record Checkout(String phonepeOrderId, String redirectUrl) {
    }

    /** {@code state} is PENDING, COMPLETED or FAILED, from the root of the response only. */
    public record PaymentStatus(String state, long amountPaise, String phonepeOrderId, String transactionId,
                                String paymentMode, String errorCode) {
    }

    public record RefundStatus(String state, String refundId, Long amountPaise, String errorCode) {
    }

    private final PhonePeProperties properties;
    private final String apiBase;
    private final String authBase;
    private final boolean enabled;
    private final RestTemplate http;
    private final ObjectMapper mapper = new ObjectMapper();

    private String token;
    private long tokenExpiresAt;

    @Autowired
    public PhonePeClient(PhonePeProperties properties, Environment environment) {
        this(properties, environment.acceptsProfiles(Profiles.of("prod")),
                isSandbox(properties) ? SANDBOX : PRODUCTION,
                isSandbox(properties) ? SANDBOX : PRODUCTION_AUTH);
    }

    PhonePeClient(PhonePeProperties properties, boolean prodProfile, String apiBase, String authBase) {
        this.properties = properties;
        this.apiBase = apiBase;
        this.authBase = authBase;
        boolean configured = StringUtils.hasText(properties.getClientId())
                && StringUtils.hasText(properties.getClientSecret())
                && StringUtils.hasText(properties.getClientVersion());
        boolean sandboxInProd = prodProfile && isSandbox(properties);
        if (configured && sandboxInProd) {
            log.error("[PhonePe] Sandbox credentials are refused in production: test payments would confirm real orders");
        }
        this.enabled = configured && !sandboxInProd;
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(5)).build());
        factory.setReadTimeout(Duration.ofSeconds(15));
        this.http = new RestTemplate(factory);
        log.info("[PhonePe] enabled={} environment={}", enabled, isSandbox(properties) ? "SANDBOX" : "PRODUCTION");
    }

    private static boolean isSandbox(PhonePeProperties properties) {
        // Anything that is not clearly production is treated as sandbox, so a typo can never go live.
        return !"PRODUCTION".equalsIgnoreCase(String.valueOf(properties.getEnvironment()).trim());
    }

    public boolean isEnabled() {
        return enabled;
    }

    public Checkout createCheckout(String merchantOrderId, long amountPaise, String returnUrl, long expireAfterSeconds) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("merchantOrderId", merchantOrderId);
        body.put("amount", amountPaise);
        body.put("expireAfter", expireAfterSeconds);
        body.put("paymentFlow", Map.of("type", "PG_CHECKOUT", "merchantUrls", Map.of("redirectUrl", returnUrl)));
        JsonNode node;
        try {
            node = call(HttpMethod.POST, "/checkout/v2/pay", body);
        } catch (RestClientResponseException e) {
            log.error("[PhonePe] Create payment rejected | ref={} status={} code={}",
                    merchantOrderId, e.getStatusCode().value(), errorCode(e));
            throw new IllegalStateException("PhonePe could not start this payment. Please try again or choose another method.", e);
        } catch (RuntimeException e) {
            log.error("[PhonePe] Create payment failed | ref={}", merchantOrderId, e);
            throw new IllegalStateException("PhonePe is not reachable right now. Please try again or choose another method.", e);
        }
        String redirectUrl = text(node, "redirectUrl");
        if (redirectUrl == null || !redirectUrl.startsWith("https://")) {
            throw new IllegalStateException("PhonePe did not return a payment page. Please try again.");
        }
        return new Checkout(text(node, "orderId"), redirectUrl);
    }

    /** Throws when the status could not be read; callers must then leave the payment pending. */
    public PaymentStatus paymentStatus(String merchantOrderId) {
        JsonNode node = call(HttpMethod.GET, "/checkout/v2/order/" + merchantOrderId + "/status?details=false", null);
        String state = text(node, "state");
        if (state == null || !node.path("amount").isIntegralNumber()) {
            throw new IllegalStateException("PhonePe status response is incomplete");
        }
        JsonNode attempt = node.path("paymentDetails").path(0);
        return new PaymentStatus(state, node.path("amount").asLong(), text(node, "orderId"),
                text(attempt, "transactionId"), text(attempt, "paymentMode"),
                text(node, "errorCode") != null ? text(node, "errorCode") : text(attempt, "errorCode"));
    }

    /**
     * Requests a refund and returns PhonePe's refund id. PhonePe allows one refund per {@code merchantRefundId},
     * so repeating a request with the same id cannot pay the customer twice.
     */
    public String refund(String merchantRefundId, String originalMerchantOrderId, long amountPaise) {
        if (!enabled) {
            throw new RazorpayService.RefundException("PhonePe is not configured; cannot refund", true, null);
        }
        try {
            JsonNode node = call(HttpMethod.POST, "/payments/v2/refund", Map.of(
                    "merchantRefundId", merchantRefundId,
                    "originalMerchantOrderId", originalMerchantOrderId,
                    "amount", amountPaise));
            String refundId = text(node, "refundId");
            if (refundId == null) {
                throw new RazorpayService.RefundException("PhonePe refund response missing id", false, null);
            }
            if ("FAILED".equals(text(node, "state"))) {
                throw new RazorpayService.RefundException("PhonePe reported the refund as failed", true, null);
            }
            return refundId;
        } catch (RazorpayService.RefundException e) {
            throw e;
        } catch (RestClientResponseException e) {
            log.error("[PhonePe] Refund rejected | refundKey={} status={} code={}",
                    merchantRefundId, e.getStatusCode().value(), errorCode(e));
            throw new RazorpayService.RefundException("PhonePe refund failed: status=" + e.getStatusCode().value()
                    + " code=" + errorCode(e), isDefinite(e), e);
        } catch (RuntimeException e) {
            throw new RazorpayService.RefundException("PhonePe refund outcome unknown: " + e.getMessage(), false, e);
        }
    }

    /** Empty when PhonePe has no refund with this id. Throws when the answer is unknown. */
    public Optional<RefundStatus> refundStatus(String merchantRefundId) {
        try {
            JsonNode node = call(HttpMethod.GET, "/payments/v2/refund/" + merchantRefundId + "/status", null);
            String state = text(node, "state");
            if (state == null) {
                throw new IllegalStateException("PhonePe refund status response is incomplete");
            }
            return Optional.of(new RefundStatus(state, text(node, "refundId"),
                    node.path("amount").isIntegralNumber() ? node.path("amount").asLong() : null, text(node, "errorCode")));
        } catch (RestClientResponseException e) {
            if (isDefinite(e)) {
                return Optional.empty();
            }
            throw new IllegalStateException("PhonePe refund lookup failed: status=" + e.getStatusCode().value(), e);
        }
    }

    public boolean isWebhookConfigured() {
        return StringUtils.hasText(properties.getWebhookUsername()) && StringUtils.hasText(properties.getWebhookPassword());
    }

    /** PhonePe sends {@code Authorization: SHA256(username:password)} as hex. */
    public boolean isValidWebhookAuthorization(String header) {
        if (!isWebhookConfigured() || !StringUtils.hasText(header)) {
            return false;
        }
        try {
            byte[] expected = MessageDigest.getInstance("SHA-256").digest(
                    (properties.getWebhookUsername().trim() + ":" + properties.getWebhookPassword().trim())
                            .getBytes(StandardCharsets.UTF_8));
            return MessageDigest.isEqual(
                    HexFormat.of().formatHex(expected).getBytes(StandardCharsets.US_ASCII),
                    header.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    // ── Internals ────────────────────────────────────────────────────────────

    private JsonNode call(HttpMethod method, String path, Object body) {
        if (!enabled) {
            throw new IllegalStateException("PhonePe is not configured");
        }
        String current = accessToken(null);
        try {
            return exchange(method, path, body, current);
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() != 401) {
                throw e;
            }
            // The token was revoked early; the request was not processed, so one repeat is safe.
            return exchange(method, path, body, accessToken(current));
        }
    }

    private JsonNode exchange(HttpMethod method, String path, Object body, String accessToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set(HttpHeaders.AUTHORIZATION, "O-Bearer " + accessToken);
        return parse(http.exchange(apiBase + path, method, new HttpEntity<>(body, headers), String.class).getBody());
    }

    private synchronized String accessToken(String rejected) {
        long now = Instant.now().getEpochSecond();
        if (token != null && !token.equals(rejected) && now < tokenExpiresAt - TOKEN_MARGIN_SECONDS) {
            return token;
        }
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("client_id", properties.getClientId().trim());
        form.add("client_version", properties.getClientVersion().trim());
        form.add("client_secret", properties.getClientSecret().trim());
        form.add("grant_type", "client_credentials");
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        try {
            JsonNode node = parse(http.postForObject(authBase + "/v1/oauth/token", new HttpEntity<>(form, headers), String.class));
            String fresh = text(node, "access_token");
            if (fresh == null) {
                throw new IllegalStateException("PhonePe token response missing access_token");
            }
            token = fresh;
            tokenExpiresAt = node.path("expires_at").asLong(now + TOKEN_MARGIN_SECONDS + 60);
            return token;
        } catch (RestClientResponseException e) {
            // Not rethrown as-is: an auth failure must not look like PhonePe rejecting a refund or order.
            throw new IllegalStateException("PhonePe authorization failed: status=" + e.getStatusCode().value());
        }
    }

    private JsonNode parse(String body) {
        try {
            JsonNode node = body == null ? null : mapper.readTree(body);
            if (node == null || !node.isObject()) {
                throw new IllegalStateException("PhonePe returned an empty response");
            }
            return node;
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("PhonePe returned an unreadable response");
        }
    }

    private String errorCode(RestClientResponseException e) {
        try {
            String code = text(mapper.readTree(e.getResponseBodyAsString()), "code");
            return code == null ? "unknown" : code;
        } catch (Exception ignored) {
            return "unknown";
        }
    }

    /** 4xx other than auth, timeout and rate limits: PhonePe understood the request and refused it. */
    private static boolean isDefinite(RestClientResponseException e) {
        int status = e.getStatusCode().value();
        return status >= 400 && status < 500 && status != 401 && status != 403 && status != 408 && status != 429;
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value != null && value.isTextual() && StringUtils.hasText(value.asText()) ? value.asText() : null;
    }
}
