-- A customer's orders are looked up by phone as well as by account, now every few seconds while an order is open.
CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders (phone);
