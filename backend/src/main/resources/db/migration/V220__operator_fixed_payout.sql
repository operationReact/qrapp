-- For an approved item the operator is paid its approved cost plus the approved profit, whatever the customer paid.
-- GST, the payment fee, our own fees, discounts and price rounding are Bro & Bro's.
ALTER TABLE menu_item ADD COLUMN operator_credit NUMERIC(10,2) CHECK (operator_credit > 0);

-- The amount that was agreed when the order was placed. A later change to the menu never changes it.
CREATE TABLE operator_item_credit (
    order_item_id BIGINT PRIMARY KEY REFERENCES order_item(id) ON DELETE CASCADE,
    unit_amount NUMERIC(10,2) NOT NULL
);
CREATE FUNCTION snapshot_operator_item_credit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO operator_item_credit (order_item_id, unit_amount)
    SELECT NEW.id, m.operator_credit FROM menu_item m WHERE m.id = NEW.item_id AND m.operator_credit IS NOT NULL
    ON CONFLICT (order_item_id) DO NOTHING;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_snapshot_operator_item_credit
    AFTER INSERT ON order_item FOR EACH ROW EXECUTE FUNCTION snapshot_operator_item_credit();

-- What an order pays the operator. An order with a cooked item that was never approved, or with a paid add-on, is not here:
-- it is settled by percentages, as before. Bro & Bro's own packaged products count as nothing for the operator.
CREATE VIEW operator_order_credit AS
SELECT oi.order_id, sum(coalesce(c.unit_amount, 0) * oi.quantity) AS amount
FROM order_item oi JOIN menu_item m ON m.id = oi.item_id LEFT JOIN operator_item_credit c ON c.order_item_id = oi.id
GROUP BY oi.order_id
HAVING count(c.order_item_id) > 0 AND bool_and(c.order_item_id IS NOT NULL OR m.product_type = 'RETAIL_PRODUCT')
   AND bool_and(NOT EXISTS (SELECT 1 FROM order_item_addon a WHERE a.order_item_id = oi.id AND a.price_delta > 0));

-- NULL = this order is settled by percentages.
ALTER TABLE operator_settlement_draft_line ADD COLUMN operator_credit NUMERIC(19,2);
