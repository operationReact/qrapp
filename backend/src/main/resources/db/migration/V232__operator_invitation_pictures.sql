-- The animated pictures in one operator's emails, drawn when they are invited. Emails already sent keep pointing at the set they were sent with.
CREATE TABLE operator_art (
    token VARCHAR(64) PRIMARY KEY,
    onboarding_id BIGINT NOT NULL REFERENCES operator_onboarding(id) ON DELETE CASCADE,
    made_from TEXT NOT NULL,
    invite BYTEA NOT NULL,
    soon BYTEA NOT NULL,
    opened BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX operator_art_latest ON operator_art(onboarding_id, created_at DESC);
-- The address is asked for in parts, so it can be shown again part by part. business_address keeps the whole of it.
ALTER TABLE operator_onboarding ADD COLUMN address_line VARCHAR(400), ADD COLUMN city VARCHAR(120), ADD COLUMN state VARCHAR(80), ADD COLUMN pincode VARCHAR(6);
