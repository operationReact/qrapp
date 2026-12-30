-- Bro & Bro's share of one item, as a % of its price before GST. NULL = the usual share for every item.
-- It never changes what the operator is paid. The platform fee stays as it is and the revenue share is the rest.
ALTER TABLE menu_item ADD COLUMN bro_share_percent NUMERIC(5,2) CHECK (bro_share_percent >= 0 AND bro_share_percent <= 100);

-- The share an item was approved with.
ALTER TABLE IF EXISTS menu_price_review_item ADD COLUMN share_percent NUMERIC(5,2);

-- The share an item had when it was sold, so that a later change never changes the earnings of an earlier sale.
ALTER TABLE operator_item_credit ADD COLUMN bro_share_percent NUMERIC(5,2);
CREATE OR REPLACE FUNCTION snapshot_operator_item_credit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO operator_item_credit (order_item_id, unit_amount, unit_cost, bro_share_percent)
    SELECT NEW.id, m.operator_credit, CASE WHEN m.estimated_cost > 0 AND m.estimated_cost <= m.operator_credit THEN m.estimated_cost END, m.bro_share_percent
    FROM menu_item m WHERE m.id = NEW.item_id AND m.operator_credit IS NOT NULL
    ON CONFLICT (order_item_id) DO NOTHING;
    RETURN NEW;
END;
$$;
