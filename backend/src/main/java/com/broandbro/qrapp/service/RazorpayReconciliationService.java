package com.broandbro.qrapp.service;

import com.broandbro.qrapp.enums.TransactionStatus;
import com.broandbro.qrapp.time.BusinessTime;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.dto.VerifyPaymentRequest;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.repository.RazorpayPaymentChecks;
import com.broandbro.qrapp.repository.RazorpayPaymentChecks.Check;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Reads the outcome of Razorpay checkouts from Razorpay itself. A closed app, a lost connection or a missed webhook
 * then never leaves a customer's money without its order or wallet credit. Applying an outcome twice changes nothing.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RazorpayReconciliationService {
    static final Duration ABANDONED_AFTER = Duration.ofMinutes(30), STOP_AFTER = Duration.ofHours(24), FORGOTTEN_AFTER = Duration.ofHours(1);

    private final RazorpayPaymentChecks checks;
    private final RazorpayService razorpay;
    private final WalletService wallets;
    private final OrderService orderService;
    private final OrderRepository orders;

    /** The app says a top-up was paid. Its signature proves the payment is real; Razorpay says whether the money arrived. */
    public TransactionStatus confirmTopUp(User user, VerifyPaymentRequest request) {
        String providerOrderId = request.getRazorpayOrderId();
        if (wallets.topUpStatus(user, providerOrderId) == TransactionStatus.SUCCESS) return TransactionStatus.SUCCESS;
        if (!razorpay.verifySignature(providerOrderId, request.getRazorpayPaymentId(), request.getRazorpaySignature())) {
            log.warn("[Wallet] Top-up signature rejected | providerOrderId={} userId={}", providerOrderId, user.getId());
            throw new IllegalArgumentException("We couldn't verify this payment. If money left your account, it will be added to your wallet or returned to you.");
        }
        return refreshTopUp(user, providerOrderId);
    }

    /** The customer's own top-up, asking Razorpay first while it is still open. */
    public TransactionStatus refreshTopUp(User user, String providerOrderId) {
        TransactionStatus status = wallets.topUpStatus(user, providerOrderId);
        if (status == TransactionStatus.SUCCESS || !providerOrderId.startsWith("order_")) return status;
        checks.track(providerOrderId, RazorpayPaymentChecks.WALLET_TOPUP);
        if (checks.mayAskNow(providerOrderId)) {
            try {
                settleTopUp(providerOrderId, razorpay.orderPayments(providerOrderId));
            } catch (RuntimeException ex) {
                log.warn("[Wallet] Top-up check deferred | providerOrderId={} reason={}", providerOrderId, ex.getMessage());
            }
        }
        return wallets.topUpStatus(user, providerOrderId);
    }

    @Scheduled(initialDelay = 60_000, fixedDelay = 20_000)
    public void sweep() {
        if (!razorpay.isEnabled()) return;
        for (Check check : checks.due(30)) {
            try {
                run(check, Instant.now());
            } catch (RuntimeException ex) {
                log.warn("[Razorpay] Payment check failed; will retry | providerOrderId={} reason={}", check.providerOrderId(), ex.getMessage());
                checks.again(check.providerOrderId(), Duration.ofMinutes(10));
            }
        }
    }

    /** Orders left unpaid before unpaid orders were closed by themselves, or missed while the server was away. */
    @Scheduled(initialDelay = 90_000, fixedDelay = 600_000)
    public void pickUpForgottenOrders() {
        if (!razorpay.isEnabled()) return;
        int found = checks.trackForgottenOrders(BusinessTime.now().minus(FORGOTTEN_AFTER));
        if (found > 0) log.info("[Razorpay] Asking again about {} unpaid orders", found);
    }

    void run(Check check, Instant now) {
        String id = check.providerOrderId();
        if (settledAlready(check)) { checks.done(id); return; }
        List<RazorpayService.OrderPayment> payments = razorpay.orderPayments(id);
        if (check.isTopUp() ? settleTopUp(id, payments) : settleOrder(id, payments)) { checks.done(id); return; }

        Duration age = Duration.between(check.createdAt(), now);
        boolean open = payments.stream().anyMatch(payment -> "created".equals(payment.status()) || "authorized".equals(payment.status()));
        boolean stop = age.compareTo(STOP_AFTER) > 0;
        boolean abandoned = !open && age.compareTo(ABANDONED_AFTER) > 0;
        if (check.isTopUp() && (stop || abandoned)) wallets.closeTopUp(id, "Payment was not completed");
        // The kitchen never saw this order. It is still checked for a day: money that arrives late is sent straight back.
        if (!check.isTopUp() && abandoned) orders.findByRazorpayOrderId(id).ifPresent(order -> orderService.cancelUnpaidOrder(order.getId(), "Online payment was not completed"));
        if (stop) checks.done(id);
        else checks.again(id, age.toMinutes() < 10 ? Duration.ofMinutes(1) : age.toMinutes() < 60 ? Duration.ofMinutes(5) : Duration.ofHours(1));
    }

    private boolean settledAlready(Check check) {
        if (check.isTopUp()) return wallets.isTopUpCredited(check.providerOrderId());
        return orders.findByRazorpayOrderId(check.providerOrderId())
                .map(order -> !"PENDING".equalsIgnoreCase(order.getPaymentStatus())).orElse(true);
    }

    private boolean settleOrder(String id, List<RazorpayService.OrderPayment> payments) {
        var paid = payments.stream().filter(payment -> "captured".equals(payment.status())).findFirst();
        paid.ifPresent(payment -> {
            log.warn("[Razorpay] Payment found by checking, not by webhook | providerOrderId={} paymentId={}", id, payment.id());
            orderService.markOrderPaidByRazorpayOrderId(id, payment.id());
        });
        return paid.isPresent();
    }

    private boolean settleTopUp(String id, List<RazorpayService.OrderPayment> payments) {
        for (RazorpayService.OrderPayment payment : payments) {
            if (!"captured".equals(payment.status()) && !"refunded".equals(payment.status())) continue;
            if (payment.refundedPaise() > 0 || "refunded".equals(payment.status())) {
                // Already sent back from the Razorpay dashboard, so it must not become wallet money as well.
                wallets.closeTopUp(id, "Payment was returned to you");
                log.warn("[Wallet] Top-up not credited because it was refunded | providerOrderId={} paymentId={}", id, payment.id());
                return true;
            }
            wallets.completeRazorpayTopUp(id, payment.id(), payment.amountPaise());
            return true;
        }
        return false;
    }
}
