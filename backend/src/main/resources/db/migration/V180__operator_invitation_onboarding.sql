-- Separate invitation and activation capabilities; store only SHA-256 digests.
CREATE TABLE operator_onboarding (
 id BIGSERIAL PRIMARY KEY,
 location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 expected_revision_id BIGINT REFERENCES location_operating_model_revision(id),
 invited_business VARCHAR(200) NOT NULL,
 contact_name VARCHAR(160) NOT NULL,
 email VARCHAR(254) NOT NULL,
 phone VARCHAR(40) NOT NULL,
 status VARCHAR(24) NOT NULL CHECK(status IN ('INVITED','SUBMITTED','CHANGES_REQUIRED','APPROVED','ACTIVE','REVOKED')),
 invite_hash VARCHAR(64) UNIQUE,
 invite_expires_at TIMESTAMPTZ NOT NULL,
 activation_hash VARCHAR(64) UNIQUE,
 activation_expires_at TIMESTAMPTZ,
 legal_name VARCHAR(200),
 trade_name VARCHAR(200),
 business_type VARCHAR(40),
 business_address VARCHAR(1000),
 gstin VARCHAR(15),
 fssai VARCHAR(14),
 declaration_at TIMESTAMPTZ,
 review_note VARCHAR(1000),
 platform_commission NUMERIC(5,2),
 space_commission NUMERIC(5,2),
 settlement_cycle VARCHAR(12),
 agreement_reference VARCHAR(200),
 approved_at TIMESTAMPTZ,
 approved_by VARCHAR(160),
 operator_id BIGINT REFERENCES food_court_operator(id),
 user_id BIGINT REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 created_by VARCHAR(160) NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 activated_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_operator_pending_location ON operator_onboarding(location_id)
 WHERE status IN ('INVITED','SUBMITTED','CHANGES_REQUIRED','APPROVED');
CREATE TABLE operator_onboarding_audit (
 id BIGSERIAL PRIMARY KEY,
 onboarding_id BIGINT NOT NULL REFERENCES operator_onboarding(id),
 event VARCHAR(40) NOT NULL,
 actor VARCHAR(160) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
