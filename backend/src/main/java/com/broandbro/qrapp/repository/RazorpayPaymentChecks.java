package com.broandbro.qrapp.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/** Razorpay checkouts whose outcome still has to be read from Razorpay. */
@Repository
@RequiredArgsConstructor
public class RazorpayPaymentChecks {
    public static final String ORDER = "ORDER", WALLET_TOPUP = "WALLET_TOPUP";

    public record Check(String providerOrderId, String purpose, Instant createdAt) {
        public boolean isTopUp() { return WALLET_TOPUP.equals(purpose); }
    }

    private final JdbcTemplate db;

    public void track(String providerOrderId, String purpose) {
        db.update("INSERT INTO razorpay_payment_checks (provider_order_id, purpose, next_check_at) VALUES (?, ?, now() + interval '1 minute') ON CONFLICT DO NOTHING",
                providerOrderId, purpose);
    }

    /**
     * Orders still waiting for an online payment that nothing is checking any more. They are asked about once more and,
     * being this old, closed at once when Razorpay has no money for them.
     */
    public int trackForgottenOrders(LocalDateTime placedBefore) {
        return db.update("""
                INSERT INTO razorpay_payment_checks (provider_order_id, purpose, created_at, next_check_at)
                SELECT DISTINCT razorpay_order_id, 'ORDER', now() - interval '1 hour', now() FROM orders
                WHERE payment_method = 'RAZORPAY' AND upper(payment_status) = 'PENDING' AND status IN ('ORDER_PLACED', 'PRE_ORDERED')
                  AND razorpay_order_id LIKE 'order\\_%' AND created_at < ?
                ON CONFLICT DO NOTHING""", placedBefore);
    }

    public List<Check> due(int limit) {
        return db.query("SELECT provider_order_id, purpose, created_at FROM razorpay_payment_checks WHERE next_check_at <= now() ORDER BY next_check_at LIMIT ?",
                (row, n) -> new Check(row.getString(1), row.getString(2), row.getTimestamp(3).toInstant()), limit);
    }

    /** False when Razorpay was asked about this payment within the last two seconds. */
    public boolean mayAskNow(String providerOrderId) {
        return db.update("UPDATE razorpay_payment_checks SET last_checked_at = clock_timestamp() WHERE provider_order_id = ? AND (last_checked_at IS NULL OR last_checked_at < clock_timestamp() - interval '2 seconds')",
                providerOrderId) == 1;
    }

    public void again(String providerOrderId, Duration after) {
        db.update("UPDATE razorpay_payment_checks SET next_check_at = now() + ? * interval '1 second' WHERE provider_order_id = ?", after.toSeconds(), providerOrderId);
    }

    public void done(String providerOrderId) {
        db.update("DELETE FROM razorpay_payment_checks WHERE provider_order_id = ?", providerOrderId);
    }
}
