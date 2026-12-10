-- Keep supplier and corporate partner identities unchanged.
CREATE TABLE food_court_operator (
 id BIGSERIAL PRIMARY KEY,
 legal_name VARCHAR(200) NOT NULL CHECK (length(trim(legal_name)) > 0),
 contact_name VARCHAR(160),
 contact_phone VARCHAR(40),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 created_by VARCHAR(160) NOT NULL
);
CREATE UNIQUE INDEX uq_food_court_operator_name ON food_court_operator (lower(trim(legal_name)));

-- Explicit configuration only. Unconfigured existing locations are not silently classified.
-- Append-only revisions retain the agreed rates; no payment or settlement is executed here.
CREATE TABLE location_operating_model_revision (
 id BIGSERIAL PRIMARY KEY,
 location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 operating_model VARCHAR(24) NOT NULL,
 operator_id BIGINT REFERENCES food_court_operator(id) ON DELETE RESTRICT,
 platform_commission NUMERIC(5,2) NOT NULL,
 space_commission NUMERIC(5,2) NOT NULL,
 settlement_cycle VARCHAR(12),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 created_by VARCHAR(160) NOT NULL,
 CONSTRAINT ck_operating_model CHECK (
   (operating_model = 'SELF_OPERATED' AND operator_id IS NULL AND platform_commission = 0 AND space_commission = 0 AND settlement_cycle IS NULL)
   OR (operating_model = 'OPERATOR_MANAGED' AND operator_id IS NOT NULL AND platform_commission >= 0 AND space_commission >= 0
       AND platform_commission + space_commission <= 100 AND settlement_cycle IS NOT NULL AND settlement_cycle IN ('DAILY','WEEKLY','MONTHLY'))
 )
);
CREATE INDEX idx_location_operating_revision ON location_operating_model_revision(location_id, id DESC);

-- Operator accounts are deliberately separate from generic user_location_access.
-- Each operator account belongs to exactly one independent business.
CREATE TABLE food_court_operator_user (
 user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 operator_id BIGINT NOT NULL REFERENCES food_court_operator(id) ON DELETE RESTRICT,
 active BOOLEAN NOT NULL DEFAULT true,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 created_by VARCHAR(160) NOT NULL
);
CREATE INDEX idx_operator_user_operator ON food_court_operator_user(operator_id);

-- Capture the agreement revision at order creation. Never apply new rates to old orders.
CREATE TABLE operating_order_attribution (
 order_id BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
 revision_id BIGINT NOT NULL REFERENCES location_operating_model_revision(id) ON DELETE RESTRICT,
 recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_operating_order_revision ON operating_order_attribution(revision_id);
CREATE FUNCTION snapshot_operating_order_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO operating_order_attribution(order_id, revision_id)
 SELECT NEW.id, r.id FROM location_operating_model_revision r
 WHERE r.location_id = NEW.location_id ORDER BY r.id DESC LIMIT 1
 ON CONFLICT (order_id) DO NOTHING;
 RETURN NEW;
END;
$$;
CREATE TRIGGER trg_snapshot_operating_order_revision
 AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION snapshot_operating_order_revision();

-- A conservative review view, not a payable ledger. Refunded, pending, incomplete,
-- cancelled, pre-order and missing-tax records require separate reconciliation.
CREATE VIEW operating_order_commission_review AS
SELECT o.id AS order_id, o.order_number, o.location_id, o.created_at, o.status, o.payment_status,
       a.revision_id, r.operator_id, r.operating_model, r.platform_commission, r.space_commission,
       o.grand_total, o.tax,
       CASE WHEN o.status IN ('COMPLETED','DELIVERED') AND upper(o.payment_status) = 'PAID'
            AND NOT o.pre_order AND o.grand_total IS NOT NULL AND o.tax IS NOT NULL
            AND o.tax >= 0 AND o.grand_total >= o.tax
            AND coalesce(o.refund_amount, 0) = 0
            AND NOT EXISTS (SELECT 1 FROM order_refunds rf WHERE rf.order_id = o.id)
            THEN o.grand_total - o.tax ELSE NULL END AS eligible_sales
FROM operating_order_attribution a
JOIN orders o ON o.id = a.order_id
JOIN location_operating_model_revision r ON r.id = a.revision_id
WHERE o.location_id = r.location_id;

-- Finance review drafts freeze order amounts and commissions for reconciliation.
-- No payout integration; recorded charges must come from actual finance records.
CREATE TABLE operator_settlement_draft (
 id BIGSERIAL PRIMARY KEY,
 operator_id BIGINT NOT NULL REFERENCES food_court_operator(id),
 location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 period_from DATE NOT NULL,
 period_to DATE NOT NULL CHECK (period_to >= period_from),
 gateway_charges NUMERIC(19,2) NOT NULL CHECK (gateway_charges >= 0),
 commission_tax NUMERIC(19,2) NOT NULL CHECK (commission_tax >= 0),
 withholding NUMERIC(19,2) NOT NULL CHECK (withholding >= 0),
 reconciliation_reference VARCHAR(200) NOT NULL,
 created_by VARCHAR(160) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 voided_at TIMESTAMPTZ,
 voided_by VARCHAR(160)
);
CREATE TABLE operator_settlement_draft_line (
 draft_id BIGINT NOT NULL REFERENCES operator_settlement_draft(id) ON DELETE RESTRICT,
 order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
 revision_id BIGINT NOT NULL REFERENCES location_operating_model_revision(id),
 eligible_sales NUMERIC(19,2) NOT NULL,
 customer_tax NUMERIC(19,2) NOT NULL,
 app_commission NUMERIC(19,2) NOT NULL,
 space_commission NUMERIC(19,2) NOT NULL,
 voided BOOLEAN NOT NULL DEFAULT false,
 PRIMARY KEY(draft_id,order_id)
);
CREATE UNIQUE INDEX uq_operator_active_draft_order ON operator_settlement_draft_line(order_id) WHERE NOT voided;
