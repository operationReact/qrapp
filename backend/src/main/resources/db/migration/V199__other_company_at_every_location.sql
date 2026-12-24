-- People whose company isn't listed can still register: "Other" is offered at every location, new ones included.
UPDATE customer_companies SET name = 'Other', is_active = TRUE, updated_at = now()
WHERE id = (SELECT min(id) FROM customer_companies WHERE lower(trim(name)) IN ('other', 'others'));

INSERT INTO customer_companies(name, is_active, created_at, updated_at)
SELECT 'Other', TRUE, now(), now()
WHERE NOT EXISTS (SELECT 1 FROM customer_companies WHERE name = 'Other');

INSERT INTO location_customer_company(location_id, customer_company_id, created_at)
SELECT l.id, (SELECT min(id) FROM customer_companies WHERE name = 'Other'), now() FROM locations l
ON CONFLICT (location_id, customer_company_id) DO NOTHING;

CREATE FUNCTION offer_other_company() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO location_customer_company(location_id, customer_company_id, created_at)
    SELECT NEW.id, min(id), now() FROM customer_companies WHERE name = 'Other' HAVING min(id) IS NOT NULL
    ON CONFLICT (location_id, customer_company_id) DO NOTHING;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_offer_other_company AFTER INSERT ON locations FOR EACH ROW EXECUTE FUNCTION offer_other_company();
