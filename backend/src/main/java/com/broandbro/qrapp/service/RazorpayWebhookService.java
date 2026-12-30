package com.broandbro.qrapp.service;

import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.repository.RazorpayWebhookEventRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
@RequiredArgsConstructor
@Slf4j
public class RazorpayWebhookService {

    private final RazorpayWebhookEventRepository eventRepository;
    private final OrderService orderService;
    private final RefundService refundService;
    private final WalletService walletService;
    private final OrderRepository orders;

    /** Handles refund.* events. Shares the event-id dedupe table with payment events. */
    @Transactional
    public ProcessingResult processRefundEvent(String eventId, String event, RefundService.ProviderRefundUpdate update) {
        if (StringUtils.hasText(eventId)) {
            int claimed = eventRepository.claimEvent(eventId, event, null, update.paymentId());
            if (claimed == 0) {
                log.info("[Webhook] duplicate refund event ignored eventId={} event={}", eventId, event);
                return ProcessingResult.DUPLICATE;
            }
        }
        return refundService.applyProviderRefundEvent(update)
                ? ProcessingResult.REFUND_UPDATED
                : ProcessingResult.IGNORED;
    }

    @Transactional
    public ProcessingResult process(String eventId, String event, String paymentId, String orderId) {
        if (StringUtils.hasText(eventId)) {
            int claimed = eventRepository.claimEvent(eventId, event, orderId, paymentId);
            if (claimed == 0) {
                log.info("[Webhook] duplicate event ignored eventId={} event={}", eventId, event);
                return ProcessingResult.DUPLICATE;
            }
        }

        return switch (event) {
            case "payment.authorized", "payment.captured", "order.paid" -> {
                // Authorized money is only held and can still go back to the customer: wallets and kitchens wait for the capture.
                if ("payment.authorized".equals(event)) yield ProcessingResult.IGNORED;
                if (StringUtils.hasText(orderId) && walletService.isTopUp(orderId)) {
                    walletService.completeRazorpayTopUp(orderId, paymentId, null);
                    yield ProcessingResult.WALLET_CREDITED;
                }
                if (StringUtils.hasText(orderId) && orders.findByRazorpayOrderIdForUpdate(orderId).isEmpty()) {
                    // Refusing it would make Razorpay retry for a day and then switch the webhook off for every order.
                    log.error("[Webhook] payment for an unknown order acknowledged; check the Razorpay dashboard | orderId={} paymentId={}", orderId, paymentId);
                    yield ProcessingResult.IGNORED;
                }
                if (StringUtils.hasText(orderId)) {
                    orderService.markOrderPaidByRazorpayOrderId(orderId, paymentId);
                    yield ProcessingResult.PAID;
                }
                log.info("[Webhook] event={} has no order ID; acknowledged without business update", event);
                yield ProcessingResult.IGNORED;
            }
            case "payment.failed", "payment.pending", "payment.refunded" -> {
                log.info("[Webhook] event={} received; no state transition configured", event);
                yield ProcessingResult.IGNORED;
            }
            default -> {
                log.info("[Webhook] event={} received; unsupported event acknowledged", event);
                yield ProcessingResult.IGNORED;
            }
        };
    }

    public enum ProcessingResult {
        PAID, WALLET_CREDITED, REFUND_UPDATED, IGNORED, DUPLICATE
    }
}
