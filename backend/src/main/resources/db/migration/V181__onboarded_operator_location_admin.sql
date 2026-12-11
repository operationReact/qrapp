-- Promote only verified, activated onboarding accounts whose approved food court
-- is still assigned to their operator. Preserve business and settlement records.
WITH onboarded_admin_upgrade AS (
SELECT DISTINCT a.user_id,a.location_id
FROM operator_onboarding a
JOIN users u ON u.id=a.user_id
JOIN food_court_operator_user m ON m.user_id=a.user_id AND m.operator_id=a.operator_id
JOIN locations l ON l.id=a.location_id
JOIN LATERAL (
    SELECT operator_id,operating_model FROM location_operating_model_revision
    WHERE location_id=a.location_id ORDER BY id DESC LIMIT 1
) r ON true
WHERE a.status='ACTIVE' AND u.role='OPERATOR_ADMIN'
  AND u.active AND m.active AND l.is_active
  AND r.operator_id=a.operator_id AND r.operating_model='OPERATOR_MANAGED'
  AND NOT u.is_super_user
), revoked_other_grants AS (
    UPDATE user_location_access g SET active=false
    FROM onboarded_admin_upgrade x WHERE g.user_id=x.user_id AND g.location_id<>x.location_id
    RETURNING g.user_id
), granted_location AS (
    INSERT INTO user_location_access(user_id,location_id,role,active)
    SELECT user_id,location_id,'ADMIN',true FROM onboarded_admin_upgrade
    ON CONFLICT (user_id,location_id) DO UPDATE SET role='ADMIN',active=true
    RETURNING user_id
)

-- Existing bearer sessions must sign in again under the new role.
UPDATE users u SET role='ADMIN',is_admin=true,is_super_user=false,
    default_location_id=x.location_id,token=NULL
FROM onboarded_admin_upgrade x WHERE u.id=x.user_id;
