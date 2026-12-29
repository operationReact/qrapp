-- Bro & Bro approves an operator's menu one item at a time, in the app. An item is not on the menu until it is approved.
-- WAITING: with Bro & Bro. ASKED: we asked the operator why, or suggested other numbers. REPLACED: the operator sent the item again.
ALTER TABLE menu_price_review_item
    ADD COLUMN status VARCHAR(12) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'ASKED', 'APPROVED', 'REJECTED', 'REPLACED')),
    ADD COLUMN decided_at TIMESTAMPTZ,
    ADD COLUMN decided_by VARCHAR(160);
CREATE INDEX idx_menu_price_review_item_open ON menu_price_review_item (status) WHERE status IN ('WAITING', 'ASKED');

-- What was said about an item, by either side, with the numbers proposed at the time.
CREATE TABLE menu_price_message (
    id BIGSERIAL PRIMARY KEY,
    item_id BIGINT NOT NULL REFERENCES menu_price_review_item(id) ON DELETE CASCADE,
    from_operator BOOLEAN NOT NULL,
    body VARCHAR(1000),
    cost NUMERIC(10,2),
    profit_percent NUMERIC(6,2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by VARCHAR(160) NOT NULL
);
CREATE INDEX idx_menu_price_message_item ON menu_price_message (item_id, id);

-- Sheets from before this: the whole sheet had one status. From now on each item has its own, and these columns are not used:
-- menu_price_review.status, sent_at, sent_to, finished_at, finished_by and menu_price_review_item.note.
INSERT INTO menu_price_message (item_id, from_operator, body, cost, profit_percent, created_at, created_by)
SELECT i.id, false, i.note, i.suggested_cost, i.suggested_profit_percent, coalesce(r.sent_at, r.created_at), r.created_by
FROM menu_price_review_item i JOIN menu_price_review r ON r.id = i.review_id
WHERE i.note IS NOT NULL OR i.suggested_cost IS NOT NULL OR i.suggested_profit_percent IS NOT NULL;
UPDATE menu_price_review_item i SET
    status = CASE r.status WHEN 'LIVE' THEN 'APPROVED' WHEN 'CLOSED' THEN 'REJECTED'
        WHEN 'SENT' THEN CASE WHEN i.note IS NOT NULL OR i.suggested_cost IS NOT NULL OR i.suggested_profit_percent IS NOT NULL THEN 'ASKED' ELSE 'WAITING' END
        ELSE 'WAITING' END,
    cost = CASE WHEN r.status = 'LIVE' THEN coalesce(i.suggested_cost, i.cost) ELSE i.cost END,
    profit_percent = CASE WHEN r.status = 'LIVE' THEN coalesce(i.suggested_profit_percent, i.profit_percent) ELSE i.profit_percent END,
    decided_at = r.finished_at, decided_by = r.finished_by
FROM menu_price_review r WHERE r.id = i.review_id;
