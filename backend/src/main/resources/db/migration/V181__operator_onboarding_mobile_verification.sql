-- Separate, purpose-bound OTP records; no reusable plaintext codes.
ALTER TABLE operator_onboarding ADD COLUMN phone_verified_at TIMESTAMPTZ;
ALTER TABLE operator_onboarding ADD COLUMN verified_invite_hash VARCHAR(64);
CREATE TABLE operator_onboarding_otp (
 id BIGSERIAL PRIMARY KEY,
 onboarding_id BIGINT NOT NULL REFERENCES operator_onboarding(id) ON DELETE CASCADE,
 phone VARCHAR(40) NOT NULL,
 invite_hash VARCHAR(64) NOT NULL,
 otp_hash VARCHAR(100) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 expires_at TIMESTAMPTZ NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
 state VARCHAR(20) NOT NULL CHECK(state IN ('ACTIVE','USED','EXPIRED','FAILED'))
);
CREATE INDEX idx_operator_otp_phone_time ON operator_onboarding_otp(phone,created_at DESC);
CREATE UNIQUE INDEX uq_operator_active_otp ON operator_onboarding_otp(onboarding_id) WHERE state='ACTIVE';
