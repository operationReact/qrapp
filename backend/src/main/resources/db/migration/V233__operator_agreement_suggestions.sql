-- Changes a food court operator asks for before signing, and Bro & Bro's answer to each. Together they show how the final wording came about.
CREATE TABLE operator_suggestion (
    id BIGSERIAL PRIMARY KEY,
    onboarding_id BIGINT NOT NULL REFERENCES operator_onboarding(id) ON DELETE CASCADE,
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
CREATE INDEX idx_operator_suggestion_onboarding ON operator_suggestion(onboarding_id, round, id);

ALTER TABLE operator_onboarding
    -- Set while the operator waits for our answer. Nobody can sign until then.
    ADD COLUMN suggestions_at TIMESTAMPTZ,
    ADD COLUMN answered_at TIMESTAMPTZ,
    -- The wording agreed with this operator alone. Null means the wording of terms_id.
    ADD COLUMN offer_text TEXT;
