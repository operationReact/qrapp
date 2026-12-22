-- One row per PhonePe checkout attempt, for orders and wallet top-ups.
-- The row is the lock and the idempotency record: money is applied only while moving it to COMPLETED.
CREATE TABLE phonepe_payments (
    id                 BIGSERIAL PRIMARY KEY,
    merchant_order_id  VARCHAR(63)  NOT NULL UNIQUE,
    purpose            VARCHAR(20)  NOT NULL,
    order_id           BIGINT REFERENCES orders (id),
    user_id            BIGINT,
    amount_paise       BIGINT       NOT NULL CHECK (amount_paise > 0),
    state              VARCHAR(20)  NOT NULL,
    phonepe_order_id   VARCHAR(100),
    transaction_id     VARCHAR(100),
    payment_mode       VARCHAR(40),
    error_code         VARCHAR(100),
    created_at         TIMESTAMP    NOT NULL,
    updated_at         TIMESTAMP    NOT NULL,
    completed_at       TIMESTAMP,
    last_checked_at    TIMESTAMP,
    next_check_at      TIMESTAMP
);
CREATE INDEX idx_phonepe_payments_order ON phonepe_payments (order_id);
CREATE INDEX idx_phonepe_payments_due ON phonepe_payments (next_check_at) WHERE next_check_at IS NOT NULL;
