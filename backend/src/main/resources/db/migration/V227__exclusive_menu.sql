-- Bro & Bro's own menu at a food court: products bought from suppliers and priced from their cost and the profit wanted.
-- They are ordinary catalogue products, so stock, orders, GST and the operator's share work as they already do.
ALTER TABLE vendor
    ADD COLUMN gstin VARCHAR(15),
    ADD COLUMN upi_id VARCHAR(80),
    ADD COLUMN payment_days INTEGER CHECK (payment_days BETWEEN 0 AND 180);
-- Suppliers that only Bro & Bro buys from. An operator doesn't see them.
ALTER TABLE vendor_location ADD COLUMN bro_only BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE location_product
    ADD COLUMN exclusive BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN supplier_id BIGINT REFERENCES vendor(id),
    ADD COLUMN target_profit_percent NUMERIC(7,2) CHECK (target_profit_percent BETWEEN 0 AND 1000),
    -- The price printed on the pack, if there is one. Nothing may be sold above it.
    ADD COLUMN printed_mrp NUMERIC(19,2) CHECK (printed_mrp > 0),
    ADD COLUMN removed_at TIMESTAMPTZ;
CREATE INDEX idx_location_product_exclusive ON location_product (location_id) WHERE exclusive;

-- What we bought is also an expense. STOCK is only ever written with its bill.
ALTER TABLE food_court_operating_expense DROP CONSTRAINT food_court_operating_expense_category_check;
ALTER TABLE food_court_operating_expense ADD CONSTRAINT food_court_operating_expense_category_check
    CHECK (category IN ('INGREDIENTS','PACKAGING','SALARIES','UTILITIES','RENT','MAINTENANCE','TRANSPORT','COMMISSION','OTHER','STOCK'));
ALTER TABLE mrp_purchase_receipt
    ADD COLUMN supplier_id BIGINT REFERENCES vendor(id),
    ADD COLUMN due_date DATE,
    ADD COLUMN expense_id BIGINT UNIQUE REFERENCES food_court_operating_expense(id);
CREATE INDEX idx_mrp_purchase_supplier ON mrp_purchase_receipt (location_id, supplier_id) WHERE supplier_id IS NOT NULL;

-- Money paid to a supplier. One payment can settle several bills, and a bill can be paid in parts. A wrong one is undone, never deleted.
CREATE TABLE supplier_payment (
    id BIGSERIAL PRIMARY KEY,
    location_id BIGINT NOT NULL REFERENCES locations(id),
    supplier_id BIGINT NOT NULL REFERENCES vendor(id),
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    paid_on DATE NOT NULL,
    method VARCHAR(10) NOT NULL CHECK (method IN ('UPI','BANK','CASH','CHEQUE')),
    reference VARCHAR(120),
    created_by BIGINT NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    voided_at TIMESTAMPTZ,
    voided_by BIGINT REFERENCES users(id)
);
CREATE INDEX idx_supplier_payment ON supplier_payment (location_id, supplier_id, id DESC);
CREATE TABLE supplier_payment_part (
    payment_id BIGINT NOT NULL REFERENCES supplier_payment(id),
    receipt_id BIGINT NOT NULL REFERENCES mrp_purchase_receipt(id),
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    PRIMARY KEY (payment_id, receipt_id)
);
CREATE INDEX idx_supplier_payment_part_receipt ON supplier_payment_part (receipt_id);

-- An early migration added a supplier with a fixed id. New ones must start after the highest.
SELECT setval(pg_get_serial_sequence('vendor', 'id'), greatest((SELECT coalesce(max(id), 1) FROM vendor), nextval(pg_get_serial_sequence('vendor', 'id'))));

-- What an item cost before a bill, so that undoing the bill can put it back.
ALTER TABLE mrp_purchase_batch ADD COLUMN cost_before NUMERIC(12,2);
