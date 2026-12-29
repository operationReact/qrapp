-- Bro & Bro decides, product by product, how much of its profit the operator gets. NULL = not decided yet; 0 = nothing.
ALTER TABLE location_product ADD COLUMN operator_share_percent NUMERIC(5,2) CHECK (operator_share_percent BETWEEN 0 AND 100);

-- What the operator gets for one pack now: their part of the price without GST less what the pack cost us. No GST rate chosen means 5%, as on the bill.
CREATE FUNCTION operator_product_share(assignment BIGINT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN lp.cost_price > 0
        THEN round(lp.operator_share_percent / 100 * greatest(0, round(lp.mrp / (1 + coalesce(t.gst_rate, 5) / 100), 2) - lp.cost_price), 2)
        ELSE round(lp.operator_share_percent * 0, 2) END
    FROM location_product lp JOIN product_master p ON p.id = lp.product_id LEFT JOIN tax_profile t ON t.id = p.tax_profile_id
    WHERE lp.id = assignment
$$;

-- Every share the operator was shown, so that a change is always visible to both sides.
CREATE TABLE operator_product_share_log (
    id BIGSERIAL PRIMARY KEY,
    location_product_id BIGINT NOT NULL REFERENCES location_product(id) ON DELETE CASCADE,
    share_percent NUMERIC(5,2) NOT NULL,
    unit_amount NUMERIC(10,2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_operator_product_share_log ON operator_product_share_log (location_product_id, id DESC);
CREATE FUNCTION log_operator_product_share() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE last operator_product_share_log%ROWTYPE; amount NUMERIC := operator_product_share(NEW.id);
BEGIN
    SELECT * INTO last FROM operator_product_share_log WHERE location_product_id = NEW.id ORDER BY id DESC LIMIT 1;
    IF NOT FOUND OR last.share_percent <> NEW.operator_share_percent OR last.unit_amount <> amount THEN
        INSERT INTO operator_product_share_log (location_product_id, share_percent, unit_amount) VALUES (NEW.id, NEW.operator_share_percent, amount);
    END IF;
    RETURN NULL;
END;
$$;
CREATE TRIGGER trg_log_operator_product_share AFTER INSERT OR UPDATE ON location_product
    FOR EACH ROW WHEN (NEW.operator_share_percent IS NOT NULL) EXECUTE FUNCTION log_operator_product_share();

-- The share when the order was placed. A later change never alters it.
CREATE TABLE operator_product_credit (
    order_item_id BIGINT PRIMARY KEY REFERENCES order_item(id) ON DELETE CASCADE,
    share_percent NUMERIC(5,2) NOT NULL,
    unit_amount NUMERIC(10,2) NOT NULL
);
CREATE FUNCTION snapshot_operator_product_credit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO operator_product_credit (order_item_id, share_percent, unit_amount)
    SELECT NEW.id, lp.operator_share_percent, operator_product_share(lp.id)
    FROM menu_item m JOIN location_product lp ON lp.product_id = m.product_id AND lp.location_id = m.location_id
    WHERE m.id = NEW.item_id AND m.product_type = 'RETAIL_PRODUCT' AND lp.operator_share_percent IS NOT NULL
    ON CONFLICT (order_item_id) DO NOTHING;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_snapshot_operator_product_credit AFTER INSERT ON order_item
    FOR EACH ROW EXECUTE FUNCTION snapshot_operator_product_credit();

-- What an order pays the operator: approved items in full, plus their share of our own products. As before, an order with a cooked
-- item that was never approved, or with a paid add-on, is settled by percentages; so is one with only products nobody decided on.
CREATE OR REPLACE VIEW operator_order_credit AS
SELECT oi.order_id, sum(coalesce(c.unit_amount, s.unit_amount, 0) * oi.quantity) AS amount
FROM order_item oi JOIN menu_item m ON m.id = oi.item_id
LEFT JOIN operator_item_credit c ON c.order_item_id = oi.id LEFT JOIN operator_product_credit s ON s.order_item_id = oi.id
GROUP BY oi.order_id
HAVING count(c.order_item_id) + count(s.order_item_id) > 0 AND bool_and(c.order_item_id IS NOT NULL OR m.product_type = 'RETAIL_PRODUCT')
   AND bool_and(NOT EXISTS (SELECT 1 FROM order_item_addon a WHERE a.order_item_id = oi.id AND a.price_delta > 0));
