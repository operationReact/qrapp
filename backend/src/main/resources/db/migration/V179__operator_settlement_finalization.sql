-- Preserve V176 and immutable draft lines. All payouts are externally executed
-- and independently evidenced; this migration never sends funds.
ALTER TABLE operator_settlement_draft ADD COLUMN approved_at TIMESTAMPTZ;
ALTER TABLE operator_settlement_draft ADD COLUMN approved_by VARCHAR(160);
ALTER TABLE operator_settlement_draft ADD COLUMN approved_amount NUMERIC(19,2);
ALTER TABLE operator_settlement_draft ADD COLUMN approval_reference VARCHAR(200);
ALTER TABLE operator_settlement_draft ADD COLUMN refund_deduction NUMERIC(19,2) NOT NULL DEFAULT 0;
CREATE TABLE operator_gateway_reconciliation (
 order_id BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
 payment_id VARCHAR(100) NOT NULL UNIQUE,
 gateway_order_id VARCHAR(100) NOT NULL,
 captured_amount NUMERIC(19,2) NOT NULL CHECK(captured_amount >= 0),
 fee_including_tax NUMERIC(19,2) NOT NULL CHECK(fee_including_tax >= 0),
 fee_tax NUMERIC(19,2) NOT NULL CHECK(fee_tax >= 0 AND fee_tax <= fee_including_tax),
 refunded_amount NUMERIC(19,2) NOT NULL CHECK(refunded_amount >= 0),
 checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE operator_payout (
 id BIGSERIAL PRIMARY KEY,
 draft_id BIGINT NOT NULL UNIQUE REFERENCES operator_settlement_draft(id) ON DELETE RESTRICT,
 amount NUMERIC(19,2) NOT NULL CHECK(amount >= 0),
 state VARCHAR(20) NOT NULL CHECK(state IN ('REQUESTED','RECORDED','CONFIRMED','CANCELLED')),
 requested_by VARCHAR(160) NOT NULL,
 requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 bank_reference VARCHAR(200) UNIQUE,
 recorded_by VARCHAR(160),
 recorded_at TIMESTAMPTZ,
 confirmed_by VARCHAR(160),
 confirmed_at TIMESTAMPTZ,
 evidence_reference VARCHAR(200)
);
CREATE TABLE operator_refund_adjustment (
 refund_id BIGINT PRIMARY KEY REFERENCES order_refunds(id) ON DELETE RESTRICT,
 source_draft_id BIGINT NOT NULL REFERENCES operator_settlement_draft(id),
 order_id BIGINT NOT NULL REFERENCES orders(id),
 refund_amount NUMERIC(19,2) NOT NULL CHECK(refund_amount > 0),
 tax_reversal NUMERIC(19,2) NOT NULL CHECK(tax_reversal >= 0 AND tax_reversal <= refund_amount),
 sales_reversal NUMERIC(19,2) NOT NULL CHECK(sales_reversal >= 0),
 app_credit NUMERIC(19,2) NOT NULL CHECK(app_credit >= 0),
 space_credit NUMERIC(19,2) NOT NULL CHECK(space_credit >= 0),
 deduction NUMERIC(19,2) NOT NULL CHECK(deduction >= 0),
 evidence_reference VARCHAR(200) NOT NULL,
 created_by VARCHAR(160) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 applied_draft_id BIGINT REFERENCES operator_settlement_draft(id)
);
CREATE INDEX idx_operator_refund_source ON operator_refund_adjustment(source_draft_id);
CREATE TABLE operator_settlement_audit (
 id BIGSERIAL PRIMARY KEY,
 draft_id BIGINT NOT NULL REFERENCES operator_settlement_draft(id),
 action VARCHAR(40) NOT NULL,
 actor VARCHAR(160) NOT NULL,
 reference VARCHAR(200),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE operator_gateway_reconciliation_attempt (
 order_id BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
 attempted_at TIMESTAMPTZ NOT NULL,
 outcome VARCHAR(20) NOT NULL
);
ALTER TABLE operator_settlement_draft ADD COLUMN collection_adjustment NUMERIC(19,2) NOT NULL DEFAULT 0 CHECK(collection_adjustment >= 0);
ALTER TABLE operator_settlement_draft ADD COLUMN approved_gateway_charges NUMERIC(19,2);
