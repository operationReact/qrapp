-- Bank account and PAN are encrypted in the application using an external key.
-- No raw PAN, account number, or documents are placed in the onboarding list.
ALTER TABLE operator_onboarding ADD COLUMN gst_registration_status VARCHAR(24)
 CHECK(gst_registration_status IN ('REGISTERED','UNREGISTERED','PENDING'));
ALTER TABLE operator_onboarding ADD COLUMN gst_declaration VARCHAR(500);
ALTER TABLE operator_onboarding ADD COLUMN kyc_ciphertext TEXT;
ALTER TABLE operator_onboarding ADD COLUMN pan_masked VARCHAR(16);
ALTER TABLE operator_onboarding ADD COLUMN bank_account_last4 VARCHAR(4);
ALTER TABLE operator_onboarding ADD COLUMN bank_verified_at TIMESTAMPTZ;
ALTER TABLE operator_onboarding ADD COLUMN bank_verified_by VARCHAR(160);
ALTER TABLE operator_onboarding ADD COLUMN bank_evidence_reference VARCHAR(200);
