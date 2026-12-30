package com.broandbro.qrapp.service;

import com.broandbro.qrapp.repository.RazorpayWebhookEventRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RazorpayWebhookServiceTest {

    @Mock
    private RazorpayWebhookEventRepository eventRepository;

    @Mock
    private OrderService orderService;

    @Mock
    private RefundService refundService;

    @Mock
    private WalletService walletService;

    @Mock
    private com.broandbro.qrapp.repository.OrderRepository orders;

    @Test
    void successfulPaymentEventMarksOrderPaid() {
        when(eventRepository.claimEvent("evt_1", "payment.captured", "order_1", "pay_1"))
                .thenReturn(1);
        when(orders.findByRazorpayOrderIdForUpdate("order_1")).thenReturn(java.util.Optional.of(new com.broandbro.qrapp.entity.Order()));

        RazorpayWebhookService service = new RazorpayWebhookService(eventRepository, orderService, refundService, walletService, orders);

        assertThat(service.process("evt_1", "payment.captured", "pay_1", "order_1"))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.PAID);
        verify(orderService).markOrderPaidByRazorpayOrderId("order_1", "pay_1");
    }

    @Test
    void duplicateEventDoesNotReachPaymentProcessing() {
        when(eventRepository.claimEvent("evt_1", "payment.captured", "order_1", "pay_1"))
                .thenReturn(0);

        RazorpayWebhookService service = new RazorpayWebhookService(eventRepository, orderService, refundService, walletService, orders);

        assertThat(service.process("evt_1", "payment.captured", "pay_1", "order_1"))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.DUPLICATE);
        verify(orderService, never()).markOrderPaidByRazorpayOrderId("order_1", "pay_1");
    }

    @Test
    void unknownEventIsAcknowledgedWithoutPaymentUpdate() {
        when(eventRepository.claimEvent("evt_2", "refund.created", null, null))
                .thenReturn(1);

        RazorpayWebhookService service = new RazorpayWebhookService(eventRepository, orderService, refundService, walletService, orders);

        assertThat(service.process("evt_2", "refund.created", null, null))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.IGNORED);
        verify(orderService, never()).markOrderPaidByRazorpayOrderId("order_1", "pay_1");
    }

    @Test
    void refundEventIsDeduplicatedBeforeReachingRefundService() {
        when(eventRepository.claimEvent("evt_3", "refund.processed", null, "pay_9")).thenReturn(0);
        RazorpayWebhookService service = new RazorpayWebhookService(eventRepository, orderService, refundService, walletService, orders);
        RefundService.ProviderRefundUpdate update =
                new RefundService.ProviderRefundUpdate("refund.processed", "rfnd_1", "order-3-cancel", "pay_9", 15000L);

        assertThat(service.processRefundEvent("evt_3", "refund.processed", update))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.DUPLICATE);
        verify(refundService, never()).applyProviderRefundEvent(update);
    }

    @Test
    void refundEventIsAppliedOnce() {
        when(eventRepository.claimEvent("evt_4", "refund.processed", null, "pay_9")).thenReturn(1);
        RazorpayWebhookService service = new RazorpayWebhookService(eventRepository, orderService, refundService, walletService, orders);
        RefundService.ProviderRefundUpdate update =
                new RefundService.ProviderRefundUpdate("refund.processed", "rfnd_1", "order-3-cancel", "pay_9", 15000L);
        when(refundService.applyProviderRefundEvent(update)).thenReturn(true);

        assertThat(service.processRefundEvent("evt_4", "refund.processed", update))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.REFUND_UPDATED);
    }

    @Test
    void walletTopUpIsCreditedOnlyOnceTheMoneyIsCaptured() {
        when(eventRepository.claimEvent(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any())).thenReturn(1);
        when(walletService.isTopUp("order_w")).thenReturn(true);
        RazorpayWebhookService service = new RazorpayWebhookService(eventRepository, orderService, refundService, walletService, orders);

        assertThat(service.process("evt_5", "payment.authorized", "pay_w", "order_w"))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.IGNORED);
        verify(walletService, never()).completeRazorpayTopUp("order_w", "pay_w", null);
        assertThat(service.process("evt_6", "payment.captured", "pay_w", "order_w"))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.WALLET_CREDITED);
        verify(walletService).completeRazorpayTopUp("order_w", "pay_w", null);
        verify(orderService, never()).markOrderPaidByRazorpayOrderId("order_w", "pay_w");
    }

    @Test
    void paymentForAnUnknownOrderIsAcknowledgedInsteadOfRetriedForever() {
        when(eventRepository.claimEvent("evt_7", "order.paid", "order_x", "pay_x")).thenReturn(1);
        RazorpayWebhookService service = new RazorpayWebhookService(eventRepository, orderService, refundService, walletService, orders);
        assertThat(service.process("evt_7", "order.paid", "pay_x", "order_x"))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.IGNORED);
        verify(orderService, never()).markOrderPaidByRazorpayOrderId("order_x", "pay_x");
    }

    @Test
    void heldMoneyDoesNotSendAnOrderToTheKitchen() {
        when(eventRepository.claimEvent("evt_8", "payment.authorized", "order_1", "pay_1")).thenReturn(1);
        RazorpayWebhookService service = new RazorpayWebhookService(eventRepository, orderService, refundService, walletService, orders);
        assertThat(service.process("evt_8", "payment.authorized", "pay_1", "order_1"))
                .isEqualTo(RazorpayWebhookService.ProcessingResult.IGNORED);
        verify(orderService, never()).markOrderPaidByRazorpayOrderId("order_1", "pay_1");
    }
}
