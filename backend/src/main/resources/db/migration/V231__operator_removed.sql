-- An operator with past orders is only hidden when removed: orders, payouts and the agreement keep their name. NULL = still with us.
ALTER TABLE food_court_operator ADD COLUMN removed_at TIMESTAMPTZ, ADD COLUMN removed_by VARCHAR(160);
