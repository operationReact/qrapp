-- Both sides sign the partner agreement. Bro & Bro's signature is saved with each approved version of the terms
-- and goes on every agreement sent with that version; the partner signs from the private link.
ALTER TABLE partner_terms
    ADD COLUMN signer_name VARCHAR(160),
    ADD COLUMN signer_title VARCHAR(120),
    ADD COLUMN signature BYTEA,
    ADD CONSTRAINT partner_terms_signed_together CHECK (
        (signer_name IS NULL AND signer_title IS NULL AND signature IS NULL)
        OR (signer_name IS NOT NULL AND signer_title IS NOT NULL AND signature IS NOT NULL));
ALTER TABLE partner_onboarding
    ADD COLUMN accepted_title VARCHAR(120),
    ADD COLUMN signature BYTEA;
