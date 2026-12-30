-- The making cost inside the amount agreed when the order was placed, so that a later cost never changes the profit of an earlier sale.
ALTER TABLE operator_item_credit ADD COLUMN unit_cost NUMERIC(10,2);
UPDATE operator_item_credit c SET unit_cost = m.estimated_cost
FROM order_item oi JOIN menu_item m ON m.id = oi.item_id
WHERE oi.id = c.order_item_id AND m.estimated_cost > 0 AND m.estimated_cost <= c.unit_amount;

CREATE OR REPLACE FUNCTION snapshot_operator_item_credit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO operator_item_credit (order_item_id, unit_amount, unit_cost)
    SELECT NEW.id, m.operator_credit, CASE WHEN m.estimated_cost > 0 AND m.estimated_cost <= m.operator_credit THEN m.estimated_cost END
    FROM menu_item m WHERE m.id = NEW.item_id AND m.operator_credit IS NOT NULL
    ON CONFLICT (order_item_id) DO NOTHING;
    RETURN NEW;
END;
$$;
