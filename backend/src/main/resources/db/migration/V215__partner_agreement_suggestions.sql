-- Changes a partner asks for before signing, and Bro & Bro's answer to each. Kept for good: together they show how the final wording came about.
CREATE TABLE partner_suggestion (
    id BIGSERIAL PRIMARY KEY,
    onboarding_id BIGINT NOT NULL REFERENCES partner_onboarding(id),
    round SMALLINT NOT NULL CHECK (round > 0),
    -- Which part of the agreement as it was then, counted from 0. Null asks for a new point.
    part SMALLINT CHECK (part >= 0),
    heading VARCHAR(200),
    old_text TEXT,
    want VARCHAR(1000) NOT NULL,
    why VARCHAR(500),
    status VARCHAR(10) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'AGREED', 'KEPT', 'WITHDRAWN')),
    new_text TEXT,
    reply VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    answered_at TIMESTAMPTZ,
    answered_by VARCHAR(160),
    CHECK ((part IS NULL) = (old_text IS NULL)),
    CHECK (status <> 'AGREED' OR new_text IS NOT NULL),
    CHECK (status <> 'KEPT' OR reply IS NOT NULL)
);
CREATE INDEX idx_partner_suggestion_onboarding ON partner_suggestion(onboarding_id, round, id);

ALTER TABLE partner_onboarding
    -- Set while the partner waits for our answer. Nobody can sign until then.
    ADD COLUMN suggestions_at TIMESTAMPTZ,
    ADD COLUMN answered_at TIMESTAMPTZ,
    -- The wording was changed for this partner alone, and Bro & Bro signed it again.
    ADD COLUMN tailored BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN offer_signed_at TIMESTAMPTZ,
    -- The answer carries its own link, because only the hash of the first one was kept.
    ADD COLUMN answer_token_hash VARCHAR(64) UNIQUE;
