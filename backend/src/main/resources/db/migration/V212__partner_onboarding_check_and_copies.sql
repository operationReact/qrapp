-- Partner onboarding: people copied on the emails, reminders, a cheque photo, and Bro & Bro's check before the partner can sign in.
CREATE TABLE partner_onboarding_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    cc TEXT NOT NULL DEFAULT ''
);
INSERT INTO partner_onboarding_settings(id) VALUES (1);

ALTER TABLE partner_onboarding
    ADD COLUMN cc TEXT NOT NULL DEFAULT '',
    ADD COLUMN reminders_sent SMALLINT NOT NULL DEFAULT 0,
    -- A reminder carries its own link, because only the hash of the first one was kept.
    ADD COLUMN reminder_token_hash VARCHAR(64) UNIQUE,
    ADD COLUMN cheque BYTEA,
    ADD COLUMN login_user_id BIGINT,
    ADD COLUMN checks TEXT NOT NULL DEFAULT '',
    ADD COLUMN approved_at TIMESTAMPTZ,
    ADD COLUMN approved_by VARCHAR(160);
-- Partners who signed before this step existed can already sign in.
UPDATE partner_onboarding SET approved_at = accepted_at, approved_by = created_by WHERE status = 'COMPLETED';
