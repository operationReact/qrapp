-- Every food court has an operator from its first day. Until another one is chosen it is Bro & Bro (SELF_OPERATED, no operator_id),
-- so that no order is ever left without one. Earlier orders stay as they were recorded.
WITH added AS (
  INSERT INTO location_operating_model_revision(location_id, operating_model, platform_commission, space_commission, created_by)
  SELECT l.id, 'SELF_OPERATED', 0, 0, 'default-operator' FROM locations l
  WHERE NOT EXISTS (SELECT 1 FROM location_operating_model_revision r WHERE r.location_id = l.id) ORDER BY l.id
  RETURNING id, location_id
)
-- Someone invited to run one of these can still finish joining.
UPDATE operator_onboarding o SET expected_revision_id = a.id FROM added a
WHERE o.location_id = a.location_id AND o.expected_revision_id IS NULL AND o.status IN ('INVITED','SUBMITTED','CHANGES_REQUIRED','APPROVED');

CREATE FUNCTION start_with_default_operator() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO location_operating_model_revision(location_id, operating_model, platform_commission, space_commission, created_by)
  VALUES (NEW.id, 'SELF_OPERATED', 0, 0, 'default-operator');
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_start_with_default_operator AFTER INSERT ON locations FOR EACH ROW EXECUTE FUNCTION start_with_default_operator();
