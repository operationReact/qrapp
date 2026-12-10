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
