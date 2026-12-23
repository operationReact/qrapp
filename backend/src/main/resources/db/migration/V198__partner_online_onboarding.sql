-- Online onboarding for corporate partners: approved terms, a private emailed link and the accepted copy.
CREATE TABLE partner_terms (
    id BIGSERIAL PRIMARY KEY,
    body TEXT NOT NULL CHECK (length(trim(body)) > 0),
    approved_by VARCHAR(160) NOT NULL,
    approved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE partner_onboarding (
    id BIGSERIAL PRIMARY KEY,
    partner_id BIGINT NOT NULL REFERENCES partner(id),
    terms_id BIGINT NOT NULL REFERENCES partner_terms(id),
    status VARCHAR(12) NOT NULL CHECK (status IN ('INVITED', 'COMPLETED', 'REVOKED')),
    token_hash VARCHAR(64) UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    contact_name VARCHAR(160) NOT NULL,
    email VARCHAR(254) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    locations TEXT NOT NULL,
    -- Null means no commission was offered; new_commission says whether accepting should create the rate.
    rate_percent NUMERIC(7,4) CHECK (rate_percent > 0 AND rate_percent <= 100),
    commission_basis VARCHAR(30) CHECK (commission_basis IN ('GROSS_SALES', 'NET_SALES', 'ELIGIBLE_SALES')),
    new_commission BOOLEAN NOT NULL DEFAULT FALSE,
    -- Exactly what the partner is shown and accepts.
    offer_text TEXT NOT NULL,
    offer_hash VARCHAR(64) NOT NULL,
    email_state VARCHAR(12) CHECK (email_state IN ('SENT', 'FAILED', 'UNCONFIRMED')),
    opened_at TIMESTAMPTZ,
    accepted_at TIMESTAMPTZ,
    accepted_name VARCHAR(160),
    accepted_ip VARCHAR(64),
    agreement_pdf BYTEA,
    agreement_hash VARCHAR(64),
    created_by VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((rate_percent IS NULL) = (commission_basis IS NULL)),
    CHECK (status <> 'COMPLETED' OR (accepted_at IS NOT NULL AND accepted_name IS NOT NULL AND agreement_pdf IS NOT NULL AND agreement_hash IS NOT NULL))
);
CREATE UNIQUE INDEX uq_partner_onboarding_open ON partner_onboarding(partner_id) WHERE status = 'INVITED';
CREATE INDEX idx_partner_onboarding_partner ON partner_onboarding(partner_id, id);
