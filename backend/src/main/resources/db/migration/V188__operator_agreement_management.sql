-- Legacy invitations remain identifiable. New invitations require verified execution.
ALTER TABLE operator_onboarding ADD COLUMN agreement_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE operator_onboarding ALTER COLUMN agreement_required SET DEFAULT TRUE;

CREATE TABLE agreement_template (
 id BIGSERIAL PRIMARY KEY,
 title VARCHAR(160) NOT NULL,
 version VARCHAR(40) NOT NULL,
 body TEXT NOT NULL CHECK(length(trim(body))>0),
 terms TEXT NOT NULL CHECK(length(trim(terms))>0),
 review_reference VARCHAR(500),
 reviewed_by VARCHAR(160),
 reviewed_at TIMESTAMPTZ,
 created_by VARCHAR(160) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(title,version),
 CHECK((reviewed_at IS NULL AND reviewed_by IS NULL AND review_reference IS NULL)
 OR (reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND review_reference IS NOT NULL))
);
CREATE TABLE operator_agreement (
 id BIGSERIAL PRIMARY KEY,
 onboarding_id BIGINT NOT NULL REFERENCES operator_onboarding(id),
 template_id BIGINT NOT NULL REFERENCES agreement_template(id),
 revision INTEGER NOT NULL CHECK(revision>0),
 state VARCHAR(24) NOT NULL CHECK(state IN ('ISSUED','EXECUTION_RECORDED','SUPERSEDED','CANCELLED')),
 company_name VARCHAR(200) NOT NULL,
 company_address VARCHAR(1000) NOT NULL,
 company_signer VARCHAR(160) NOT NULL,
 operator_signer VARCHAR(160) NOT NULL,
 jurisdiction VARCHAR(160) NOT NULL,
 instrument_type VARCHAR(24) NOT NULL CHECK(instrument_type IN ('OPERATING_SERVICES','SPACE_RIGHTS','OTHER')),
 effective_from DATE NOT NULL,
 effective_to DATE NOT NULL CHECK(effective_to>=effective_from),
 platform_commission NUMERIC(5,2) NOT NULL,
 space_commission NUMERIC(5,2) NOT NULL,
 settlement_cycle VARCHAR(12) NOT NULL,
 document_text TEXT NOT NULL,
 terms_text TEXT NOT NULL,
 unsigned_pdf BYTEA NOT NULL,
 unsigned_hash VARCHAR(64) NOT NULL,
 executed_pdf BYTEA,
 executed_hash VARCHAR(64),
 execution_method VARCHAR(32) CHECK(execution_method IN ('EXTERNAL_WET_INK','EXTERNAL_ESIGN')),
 authority_reference VARCHAR(500),
 stamp_reference VARCHAR(500),
 registration_reference VARCHAR(500),
 execution_reference VARCHAR(500),
 executed_recorded_by VARCHAR(160),
 executed_recorded_at TIMESTAMPTZ,
 accepted_at TIMESTAMPTZ,
 accepted_hash VARCHAR(64),
 created_by VARCHAR(160) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(onboarding_id,revision),
 CHECK(platform_commission>=0 AND space_commission>=0 AND platform_commission+space_commission<=100),
 CHECK(state<>'EXECUTION_RECORDED' OR (executed_pdf IS NOT NULL AND executed_hash IS NOT NULL
   AND executed_recorded_by IS NOT NULL AND executed_recorded_at IS NOT NULL AND authority_reference IS NOT NULL
   AND stamp_reference IS NOT NULL AND registration_reference IS NOT NULL AND execution_reference IS NOT NULL AND execution_method IS NOT NULL)),
 CHECK((accepted_at IS NULL AND accepted_hash IS NULL) OR (accepted_at IS NOT NULL AND accepted_hash=executed_hash))
);
CREATE UNIQUE INDEX uq_operator_agreement_current ON operator_agreement(onboarding_id) WHERE state IN ('ISSUED','EXECUTION_RECORDED');
CREATE TABLE operator_agreement_audit (
 id BIGSERIAL PRIMARY KEY, agreement_id BIGINT NOT NULL REFERENCES operator_agreement(id),
 event VARCHAR(40) NOT NULL, actor VARCHAR(160) NOT NULL, detail VARCHAR(500),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Separate capability for the operator to review and return an externally signed copy.
CREATE TABLE operator_agreement_signing_request (
 agreement_id BIGINT PRIMARY KEY REFERENCES operator_agreement(id),
 token_hash VARCHAR(64) UNIQUE,
 expires_at TIMESTAMPTZ NOT NULL,
 returned_pdf BYTEA,
 returned_hash VARCHAR(64),
 returned_at TIMESTAMPTZ,
 returned_signer VARCHAR(160),
 CHECK((returned_at IS NULL AND returned_pdf IS NULL AND returned_hash IS NULL AND returned_signer IS NULL)
 OR (returned_at IS NOT NULL AND returned_pdf IS NOT NULL AND returned_hash IS NOT NULL AND returned_signer IS NOT NULL AND token_hash IS NULL))
);
