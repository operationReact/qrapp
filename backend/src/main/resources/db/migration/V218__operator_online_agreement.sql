-- Food court operators read and sign their agreement online, from the invitation link. Each save of the wording is a new version,
-- signed for Bro & Bro; an invitation keeps the version it was sent with. Invitations without one use the older paper agreement.
CREATE TABLE operator_terms (
    id BIGSERIAL PRIMARY KEY,
    body TEXT NOT NULL CHECK (length(trim(body)) > 0),
    signer_name VARCHAR(160) NOT NULL,
    signer_title VARCHAR(120) NOT NULL,
    signature BYTEA NOT NULL,
    approved_by VARCHAR(160) NOT NULL,
    approved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- People copied on every operator invitation, one per line.
CREATE TABLE operator_onboarding_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    cc TEXT NOT NULL DEFAULT ''
);
INSERT INTO operator_onboarding_settings(id) VALUES (1);

ALTER TABLE operator_onboarding
    ADD COLUMN terms_id BIGINT REFERENCES operator_terms(id),
    -- When this wording was sent, which is when Bro & Bro signed it.
    ADD COLUMN offered_at TIMESTAMPTZ,
    ADD COLUMN opened_at TIMESTAMPTZ,
    ADD COLUMN cc TEXT NOT NULL DEFAULT '';

-- Every signed copy is kept. After a correction the operator signs again and the newest one counts.
CREATE TABLE operator_signed_agreement (
    id BIGSERIAL PRIMARY KEY,
    onboarding_id BIGINT NOT NULL REFERENCES operator_onboarding(id),
    terms_id BIGINT NOT NULL REFERENCES operator_terms(id),
    signer_name VARCHAR(160) NOT NULL,
    signer_title VARCHAR(120) NOT NULL,
    signature BYTEA NOT NULL,
    signed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    signed_ip VARCHAR(64),
    pdf BYTEA NOT NULL,
    pdf_hash VARCHAR(64) NOT NULL
);
CREATE INDEX idx_operator_signed_agreement ON operator_signed_agreement(onboarding_id, id DESC);
