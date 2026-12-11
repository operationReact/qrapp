-- Bank destination details are isolated from ordinary onboarding responses.
-- RDS storage encryption is enabled in the infrastructure configuration.
CREATE TABLE operator_onboarding_bank (
 onboarding_id BIGINT PRIMARY KEY REFERENCES operator_onboarding(id) ON DELETE RESTRICT,
 account_holder VARCHAR(160) NOT NULL,
 bank_name VARCHAR(160) NOT NULL,
 account_number VARCHAR(34) NOT NULL CHECK(account_number ~ '^[0-9]{6,34}$'),
 ifsc VARCHAR(11) NOT NULL CHECK(ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
 verified_at TIMESTAMPTZ,
 verified_by VARCHAR(160),
 verification_reference VARCHAR(200),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE operator_payout ADD COLUMN beneficiary_last4 VARCHAR(4);
ALTER TABLE operator_payout ADD COLUMN beneficiary_ifsc VARCHAR(11);
