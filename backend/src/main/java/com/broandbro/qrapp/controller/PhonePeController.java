package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.PhonePeClient;
import com.broandbro.qrapp.service.PhonePePaymentService;
import com.broandbro.qrapp.service.RefundService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequiredArgsConstructor
@Slf4j
public class PhonePeController {
    private static final String REFERENCE = "BB[OW]-[0-9a-f]{32}";
    private static final String REFUND_KEY = "[A-Za-z0-9_-]{1,63}";

    private final PhonePePaymentService paymentService;
    private final RefundService refundService;
    private final PhonePeClient client;
    private final ObjectMapper objectMapper;

    /** Polled by the return page. The unguessable reference is the access key; no personal data is returned. */
    @GetMapping("/api/payment/phonepe/{reference}")
    public ResponseEntity<Map<String, Object>> status(@PathVariable String reference) {
        if (!reference.matches(REFERENCE)) {
            return ResponseEntity.notFound().build();
        }
        return paymentService.view(reference)
                .map(body -> ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    /** A webhook only says "look now": the outcome itself is always read back from PhonePe. */
    @PostMapping("/webhook/phonepe")
    public ResponseEntity<Void> webhook(@RequestBody byte[] body,
                                        @RequestHeader(value = "Authorization", required = false) String authorization) {
        if (!client.isEnabled() || !client.isWebhookConfigured()) {
            log.error("[PhonePe] Webhook received but PhonePe webhook credentials are not configured");
            return ResponseEntity.status(503).build();
        }
        if (!client.isValidWebhookAuthorization(authorization)) {
            log.warn("[PhonePe] Webhook rejected: authorization mismatch");
            return ResponseEntity.status(401).build();
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(body);
        } catch (Exception e) {
            return ResponseEntity.badRequest().build();
        }
        if (root == null || !root.isObject()) {
            return ResponseEntity.badRequest().build();
        }
        String event = root.path("event").asText("");
        // PhonePe documents some refund events without the "payload" wrapper.
        JsonNode payload = root.path("payload").isObject() ? root.path("payload") : root;
        String refundKey = payload.path("merchantRefundId").asText("");
        String reference = payload.path("merchantOrderId").asText("");
        try {
            boolean known = false;
            if (refundKey.matches(REFUND_KEY)) {
                known = refundService.syncPhonePeRefund(refundKey);
            } else if (reference.matches(REFERENCE)) {
                known = paymentService.refresh(reference);
            }
            log.info("[PhonePe] Webhook handled | event={} known={}", event.replaceAll("[^a-z._]", ""), known);
            return ResponseEntity.ok().build();
        } catch (RuntimeException e) {
            log.error("[PhonePe] Webhook processing failed; PhonePe will retry", e);
            return ResponseEntity.status(503).build();
        }
    }
}
