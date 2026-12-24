-- Every Razorpay checkout is checked with Razorpay until it is settled, so money is never left waiting on one webhook.
CREATE TABLE razorpay_payment_checks (
    provider_order_id VARCHAR(128) PRIMARY KEY,
    purpose           VARCHAR(20)  NOT NULL CHECK (purpose IN ('ORDER', 'WALLET_TOPUP')),
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    next_check_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    last_checked_at   TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_razorpay_payment_checks_due ON razorpay_payment_checks (next_check_at);

-- Top-ups that never got an answer: ask once. Paid ones are credited, the rest are closed.
INSERT INTO razorpay_payment_checks (provider_order_id, purpose, created_at, next_check_at)
SELECT provider_order_id, 'WALLET_TOPUP', min(created_at), now()
FROM wallet_transactions
WHERE type = 'CREDIT' AND status = 'PENDING' AND provider_order_id LIKE 'order\_%'
GROUP BY provider_order_id;

-- An order is paid from a wallet once and refunded to it once. Older rows use random references and are not affected.
CREATE UNIQUE INDEX uq_wallet_transactions_order_reference ON wallet_transactions (reference_id)
    WHERE reference_id LIKE 'wallet\_payment\_order\_%' OR reference_id LIKE 'wallet\_refund\_order\_%';

ALTER TABLE wallets ADD CONSTRAINT wallets_balance_not_negative CHECK (balance >= 0) NOT VALID;
