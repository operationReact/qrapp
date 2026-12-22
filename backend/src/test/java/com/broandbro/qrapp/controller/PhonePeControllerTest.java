package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.PhonePeClient;
import com.broandbro.qrapp.service.PhonePePaymentService;
import com.broandbro.qrapp.service.RefundService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class PhonePeControllerTest {
    private static final String REF = "BBO-0123456789abcdef0123456789abcdef";
    private final PhonePePaymentService payments = mock(PhonePePaymentService.class);
    private final RefundService refunds = mock(RefundService.class);
    private final PhonePeClient client = mock(PhonePeClient.class);
    private final PhonePeController controller = new PhonePeController(payments, refunds, client, new ObjectMapper());

    @BeforeEach
    void setUp() {
        when(client.isEnabled()).thenReturn(true);
        when(client.isWebhookConfigured()).thenReturn(true);
        when(client.isValidWebhookAuthorization("good")).thenReturn(true);
    }

    private int post(String body, String auth) {
        return controller.webhook(body.getBytes(StandardCharsets.UTF_8), auth).getStatusCode().value();
    }

    @Test
    void aForgedWebhookDoesNothing() {
        assertThat(post("{\"event\":\"checkout.order.completed\",\"payload\":{\"merchantOrderId\":\"" + REF + "\"}}", "bad")).isEqualTo(401);
        assertThat(post("{}", null)).isEqualTo(401);
        verifyNoInteractions(payments, refunds);
    }

    @Test
    void aPaymentWebhookOnlyTriggersACheckWithPhonePe() {
        assertThat(post("{\"event\":\"checkout.order.completed\",\"payload\":{\"merchantOrderId\":\"" + REF
                + "\",\"state\":\"COMPLETED\"}}", "good")).isEqualTo(200);
        verify(payments).refresh(REF);
    }

    @Test
    void refundWebhooksWorkWithAndWithoutTheWrapper() {
        assertThat(post("{\"event\":\"pg.refund.completed\",\"payload\":{\"merchantRefundId\":\"order-1-cancel\"}}", "good")).isEqualTo(200);
        assertThat(post("{\"merchantRefundId\":\"order-2-cancel\"}", "good")).isEqualTo(200);
        verify(refunds).syncPhonePeRefund("order-1-cancel");
        verify(refunds).syncPhonePeRefund("order-2-cancel");
    }

    @Test
    void failuresAskPhonePeToRetryAndOddReferencesAreIgnored() {
        when(payments.refresh(REF)).thenThrow(new IllegalStateException("down"));
        assertThat(post("{\"payload\":{\"merchantOrderId\":\"" + REF + "\"}}", "good")).isEqualTo(503);
        assertThat(post("{\"payload\":{\"merchantOrderId\":\"../../x\"}}", "good")).isEqualTo(200);
        assertThat(post("not json", "good")).isEqualTo(400);
        assertThat(controller.status("../x").getStatusCode().value()).isEqualTo(404);
    }
}
