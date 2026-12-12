-- Provider submissions are reserved before network I/O. Unknown outcomes cannot be retried blindly.
CREATE TABLE agreement_provider_request (
 agreement_id BIGINT PRIMARY KEY REFERENCES operator_agreement(id),
 provider VARCHAR(30) NOT NULL CHECK(provider='LEEGALITY'),
 environment VARCHAR(12) NOT NULL CHECK(environment IN ('SANDBOX','PRODUCTION')),
 irn VARCHAR(100) NOT NULL UNIQUE,
 document_id VARCHAR(160),
 state VARCHAR(32) NOT NULL CHECK(state IN ('SUBMISSION_RESERVED','SUBMITTED','OUTCOME_UNKNOWN','RESPONSE_RECEIVED')),
 unsigned_hash VARCHAR(64) NOT NULL,
 stamp_series VARCHAR(160),
 stamp_review_reference VARCHAR(500) NOT NULL,
 company_email VARCHAR(254) NOT NULL,
 operator_email VARCHAR(254) NOT NULL,
 requested_by VARCHAR(160) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 last_checked_at TIMESTAMPTZ,
 response_hash VARCHAR(64),
 UNIQUE(provider,environment,document_id)
);
CREATE TABLE agreement_lifecycle_request (
 id BIGSERIAL PRIMARY KEY,
 agreement_id BIGINT NOT NULL REFERENCES operator_agreement(id),
 kind VARCHAR(20) NOT NULL CHECK(kind IN ('RENEWAL','AMENDMENT','TERMINATION')),
 state VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','IN_REVIEW','DECLINED','WITHDRAWN','RESOLVED')),
 reason VARCHAR(2000) NOT NULL CHECK(length(trim(reason))>0),
 proposed_date DATE,
 requested_by VARCHAR(160) NOT NULL,
 requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 reviewed_by VARCHAR(160),
 reviewed_at TIMESTAMPTZ,
 review_reference VARCHAR(1000)
);
CREATE UNIQUE INDEX uq_agreement_open_lifecycle ON agreement_lifecycle_request(agreement_id,kind) WHERE state IN ('OPEN','IN_REVIEW');
CREATE TABLE agreement_lifecycle_audit (
 id BIGSERIAL PRIMARY KEY,
 request_id BIGINT NOT NULL REFERENCES agreement_lifecycle_request(id),
 event VARCHAR(32) NOT NULL,
 actor VARCHAR(160) NOT NULL,
 detail VARCHAR(1000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
