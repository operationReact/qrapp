-- Admin-seeded and partner-provisioned accounts use their configured credentials as-is.
-- Retain the first-login password-change flow for any other account types.
UPDATE users
SET must_change_password = FALSE
WHERE must_change_password = TRUE
  AND (
      is_super_user = TRUE
      OR role IN ('SUPER_ADMIN', 'PARTNER_ADMIN', 'PARTNER_USER')
  );
