-- Existing pending invitations remain valid, but must complete phone verification before submission.
ALTER TABLE operator_onboarding ADD COLUMN phone_verified_at TIMESTAMPTZ;
ALTER TABLE operator_onboarding ADD COLUMN gst_registration_status VARCHAR(20) CHECK(gst_registration_status IN ('REGISTERED','UNREGISTERED','PENDING'));
-- Do not backfill verification or tax status without evidence.
