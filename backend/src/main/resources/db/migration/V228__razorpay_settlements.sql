-- Money Razorpay has paid into the company's bank account, and the payments, refunds and charges inside each payout.
CREATE TABLE razorpay_settlement (
    id                VARCHAR(64) PRIMARY KEY,
    account_key       VARCHAR(64),
    amount            NUMERIC(19, 2) NOT NULL,
    status            VARCHAR(20) NOT NULL,
    utr               VARCHAR(100),
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL,
    lines_complete    BOOLEAN NOT NULL DEFAULT false,
    lines_checked_at  TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_razorpay_settlement_created ON razorpay_settlement (created_at DESC);

CREATE TABLE razorpay_settlement_line (
    settlement_id  VARCHAR(64) NOT NULL REFERENCES razorpay_settlement (id) ON DELETE CASCADE,
    type           VARCHAR(30) NOT NULL,
    entity_id      VARCHAR(64) NOT NULL,
    payment_id     VARCHAR(64),
    order_id       VARCHAR(64),
    method         VARCHAR(30),
    amount         NUMERIC(19, 2) NOT NULL,
    tax            NUMERIC(19, 2) NOT NULL,
    credit         NUMERIC(19, 2) NOT NULL,
    debit          NUMERIC(19, 2) NOT NULL,
    created_at     TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (settlement_id, type, entity_id)
);
CREATE INDEX idx_razorpay_settlement_line_order ON razorpay_settlement_line (order_id) WHERE type = 'payment';

-- Finds the order behind a payment in a payout.
CREATE INDEX IF NOT EXISTS idx_orders_razorpay_payment ON orders (razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;
