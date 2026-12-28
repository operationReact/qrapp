-- The animated pictures in one partner's emails, drawn once from their logo. Emails already sent keep pointing at the set they were sent with.
CREATE TABLE partner_art (
    token VARCHAR(64) PRIMARY KEY,
    partner_id BIGINT NOT NULL REFERENCES partner(id) ON DELETE CASCADE,
    made_from TEXT NOT NULL,
    colours VARCHAR(40) NOT NULL,
    ratio NUMERIC(6,3) NOT NULL,
    invite BYTEA NOT NULL,
    soon BYTEA NOT NULL,
    opened BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX partner_art_latest ON partner_art(partner_id, created_at DESC);
-- Set while a password we emailed is still the only one. It stops working at this time.
ALTER TABLE users ADD COLUMN first_password_until TIMESTAMPTZ;
-- The login goes out when the food court opens, not when the agreement is signed.
ALTER TABLE partner_onboarding ADD COLUMN login_sent_at TIMESTAMPTZ, ADD COLUMN login_email_state VARCHAR(20);
