-- The kitchen ticks off single items, so a customer sees the soda is done while the chapathi is still being made.
ALTER TABLE order_item ADD COLUMN IF NOT EXISTS ready_at TIMESTAMP;
UPDATE order_item i SET ready_at = COALESCE(o.ready_at, o.completed_at, o.last_status_changed_at)
FROM orders o WHERE o.id = i.order_id AND o.status IN ('READY', 'COMPLETED') AND i.ready_at IS NULL;
