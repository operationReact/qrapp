package com.broandbro.qrapp.service;

import com.broandbro.qrapp.config.CorsOrigins;
import com.broandbro.qrapp.config.PhonePeProperties;
import com.broandbro.qrapp.entity.Order;
import com.broandbro.qrapp.entity.PhonePePayment;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.repository.PhonePePaymentRepository;
import com.broandbro.qrapp.time.BusinessTime;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Starts PhonePe checkouts and applies their outcome.
 *
 * <p>The browser return, the webhook and the sweep are only prompts to look: every outcome comes from PhonePe's
 * Order Status API, must match the amount we asked for, and is applied under a row lock, so an order is paid or a
 * wallet credited exactly once whichever signal arrives first, twice, or not at all.
 */
@Service
public class PhonePePaymentService {
    private static final Logger log = LoggerFactory.getLogger(PhonePePaymentService.class);

    static final long EXPIRE_AFTER_SECONDS = 900;
    static final long MIN_AMOUNT_PAISE = 100;
    /** The return page polls; PhonePe is asked at most this often per payment. */
    static final Duration MIN_CHECK_GAP = Duration.ofSeconds(2);
    static final Duration GIVE_UP_AFTER = Duration.ofDays(7);

    private final PhonePePaymentRepository payments;
    private final OrderRepository orders;
    private final PhonePeClient client;
    private final OrderService orderService;
    private final WalletService walletService;
    private final PhonePeProperties properties;
    private final String allowedOrigins;
    private final TransactionTemplate tx;

    public PhonePePaymentService(PhonePePaymentRepository payments, OrderRepository orders, PhonePeClient client,
                                 OrderService orderService, WalletService walletService, PhonePeProperties properties,
                                 @Value("${app.cors.allowed-origins:}") String allowedOrigins,
                                 PlatformTransactionManager transactionManager) {
        this.payments = payments;
        this.orders = orders;
        this.client = client;
        this.orderService = orderService;
        this.walletService = walletService;
        this.properties = properties;
        this.allowedOrigins = allowedOrigins;
        this.tx = new TransactionTemplate(transactionManager);
    }

    /** Runs in the order's transaction: if PhonePe refuses, the order is not created. */
    @Transactional
    public Map<String, Object> startOrderPayment(Order order, long amountPaise, String origin) {
        return start(PhonePePayment.PURPOSE_ORDER, "BBO", order.getId(), order.getUserId(), amountPaise, origin);
    }

    @Transactional
    public Map<String, Object> startWalletTopUp(User user, Long amountRupees, String origin) {
        BigDecimal amount = walletService.validateTopUpAmount(amountRupees);
        Map<String, Object> checkout = start(PhonePePayment.PURPOSE_WALLET_TOPUP, "BBW", null, user.getId(),
                amount.movePointRight(2).longValueExact(), origin);
        walletService.recordPendingPhonePeTopUp(user, amount, (String) checkout.get("reference"));
        return checkout;
    }

    private Map<String, Object> start(String purpose, String prefix, Long orderId, Long userId, long amountPaise, String origin) {
        if (amountPaise < MIN_AMOUNT_PAISE) {
            throw new IllegalArgumentException("PhonePe payments must be at least ₹1");
        }
        // Random, so knowing one reference never reveals another customer's payment.
        String reference = prefix + "-" + UUID.randomUUID().toString().replace("-", "");
        PhonePeClient.Checkout checkout = client.createCheckout(reference, amountPaise,
                returnBase(origin) + "/payment-return?ref=" + reference, EXPIRE_AFTER_SECONDS);
        LocalDateTime now = BusinessTime.now();
        PhonePePayment payment = new PhonePePayment();
        payment.setMerchantOrderId(reference);
        payment.setPurpose(purpose);
        payment.setOrderId(orderId);
        payment.setUserId(userId);
        payment.setAmountPaise(amountPaise);
        payment.setState(PhonePePayment.STATE_PENDING);
        payment.setPhonepeOrderId(checkout.phonepeOrderId());
        payment.setCreatedAt(now);
        payment.setUpdatedAt(now);
        payment.setNextCheckAt(now.plusSeconds(30));
        payments.save(payment);
        log.info("[PhonePe] Checkout started | ref={} purpose={} orderId={} amountPaise={}", reference, purpose, orderId, amountPaise);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("provider", "PHONEPE");
        result.put("reference", reference);
        result.put("redirectUrl", checkout.redirectUrl());
        result.put("amount", amountPaise);
        result.put("currency", "INR");
        return result;
    }

    /** Return to the same site the customer paid from (www or not), so they are still signed in. */
    private String returnBase(String origin) {
        String base = origin != null && !origin.contains("*") && CorsOrigins.resolve(allowedOrigins).contains(origin)
                && origin.startsWith("http") ? origin : properties.getReturnBaseUrl();
        return base.replaceAll("/+$", "");
    }

    /** Customer-facing view for the return page. Asks PhonePe when the payment is still open. */
    public Optional<Map<String, Object>> view(String reference) {
        PhonePePayment payment = payments.findByMerchantOrderId(reference).orElse(null);
        if (payment == null) {
            return Optional.empty();
        }
        boolean due = payment.getLastCheckedAt() == null
                || payment.getLastCheckedAt().isBefore(BusinessTime.now().minus(MIN_CHECK_GAP));
        if (PhonePePayment.STATE_PENDING.equals(payment.getState()) && due) {
            try {
                refresh(reference);
            } catch (RuntimeException e) {
                log.warn("[PhonePe] Status check deferred | ref={} reason={}", reference, e.getMessage());
            }
            payment = payments.findByMerchantOrderId(reference).orElseThrow();
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("reference", reference);
        body.put("state", payment.getState());
        body.put("purpose", payment.getPurpose());
        body.put("amount", BigDecimal.valueOf(payment.getAmountPaise(), 2));
        if (payment.getOrderId() != null) {
            orders.findById(payment.getOrderId()).ifPresent(order -> {
                body.put("orderId", order.getId());
                body.put("orderNumber", order.getOrderNumber());
                body.put("preOrder", order.isPreOrder());
                body.put("scheduledAt", order.getScheduledAt());
                body.put("orderCancelled", order.getStatus() == OrderStatus.CANCELLED);
            });
        }
        return Optional.of(body);
    }

    /** Reads the outcome from PhonePe and applies it. False when the reference is not ours. */
    public boolean refresh(String reference) {
        if (payments.findByMerchantOrderId(reference).isEmpty()) {
            return false;
        }
        // The network call stays outside the transaction so no row lock or connection waits on PhonePe.
        PhonePeClient.PaymentStatus status = client.paymentStatus(reference);
        tx.executeWithoutResult(ignored -> apply(reference, status));
        return true;
    }

    private void apply(String reference, PhonePeClient.PaymentStatus status) {
        PhonePePayment payment = payments.findForUpdate(reference).orElseThrow();
        boolean settled = PhonePePayment.STATE_COMPLETED.equals(payment.getState())
                || PhonePePayment.STATE_REVIEW.equals(payment.getState());
        boolean failedAlready = PhonePePayment.STATE_FAILED.equals(payment.getState());
        // A failed payment may still turn into money received; nothing else reopens a finished one.
        if (settled || (failedAlready && !"COMPLETED".equals(status.state()))) {
            return;
        }
        LocalDateTime now = BusinessTime.now();
        payment.setLastCheckedAt(now);
        payment.setUpdatedAt(now);
        payment.setPaymentMode(status.paymentMode());
        payment.setErrorCode(status.errorCode());
        if (status.transactionId() != null) {
            payment.setTransactionId(status.transactionId());
        }
        switch (status.state()) {
            case "COMPLETED" -> complete(payment, status, now);
            case "FAILED" -> fail(payment);
            default -> payment.setNextCheckAt(nextCheck(payment, now));
        }
        payments.save(payment);
    }

    private void complete(PhonePePayment payment, PhonePeClient.PaymentStatus status, LocalDateTime now) {
        payment.setNextCheckAt(null);
        if (status.amountPaise() != payment.getAmountPaise()) {
            payment.setState(PhonePePayment.STATE_REVIEW);
            log.error("[PhonePe] Amount mismatch, not fulfilled; check the PhonePe dashboard | ref={} expected={} received={}",
                    payment.getMerchantOrderId(), payment.getAmountPaise(), status.amountPaise());
            return;
        }
        payment.setState(PhonePePayment.STATE_COMPLETED);
        payment.setCompletedAt(now);
        // Visible to the refund lookup if this order was cancelled while the customer was paying.
        payments.saveAndFlush(payment);
        if (PhonePePayment.PURPOSE_ORDER.equals(payment.getPurpose())) {
            orderService.markOrderPaidByPhonePe(payment.getOrderId());
        } else {
            walletService.completePhonePeTopUp(payment.getMerchantOrderId());
        }
        log.info("[PhonePe] Payment confirmed | ref={} purpose={} orderId={}",
                payment.getMerchantOrderId(), payment.getPurpose(), payment.getOrderId());
    }

    private void fail(PhonePePayment payment) {
        payment.setState(PhonePePayment.STATE_FAILED);
        payment.setNextCheckAt(null);
        if (PhonePePayment.PURPOSE_ORDER.equals(payment.getPurpose())) {
            orderService.cancelUnpaidOrder(payment.getOrderId(), "Online payment was not completed");
        } else {
            walletService.failPhonePeTopUp(payment.getMerchantOrderId());
        }
        log.info("[PhonePe] Payment failed | ref={} code={}", payment.getMerchantOrderId(), payment.getErrorCode());
    }

    /** Keeps payments that cannot be read from blocking the rest of the queue. */
    private void postpone(String reference) {
        tx.executeWithoutResult(ignored -> payments.findForUpdate(reference)
                .filter(payment -> PhonePePayment.STATE_PENDING.equals(payment.getState()))
                .ifPresent(payment -> {
                    payment.setNextCheckAt(nextCheck(payment, BusinessTime.now()));
                    payments.save(payment);
                }));
    }

    private static LocalDateTime nextCheck(PhonePePayment payment, LocalDateTime now) {
        Duration age = Duration.between(payment.getCreatedAt(), now);
        if (age.compareTo(GIVE_UP_AFTER) > 0) {
            log.error("[PhonePe] Still pending after {} days; check the PhonePe dashboard | ref={}",
                    GIVE_UP_AFTER.toDays(), payment.getMerchantOrderId());
            return null;
        }
        if (age.toMinutes() < 30) return now.plusSeconds(30);
        if (age.toHours() < 3) return now.plusMinutes(5);
        return now.plusHours(1);
    }

    /** Safety net for customers who close the page and for webhooks that never arrive. */
    @Scheduled(initialDelay = 45_000, fixedDelay = 30_000)
    public void sweepPending() {
        if (!client.isEnabled()) {
            return;
        }
        for (PhonePePayment due : payments.findTop30ByStateAndNextCheckAtLessThanEqualOrderByNextCheckAtAsc(
                PhonePePayment.STATE_PENDING, BusinessTime.now())) {
            try {
                refresh(due.getMerchantOrderId());
            } catch (RuntimeException e) {
                log.warn("[PhonePe] Sweep check failed; will retry | ref={} reason={}", due.getMerchantOrderId(), e.getMessage());
                postpone(due.getMerchantOrderId());
            }
        }
    }
}
