-- Either side can delete an item from Menu Price Review. The row stays, so that it can be put back for a while and the history isn't lost.
ALTER TABLE menu_price_review_item DROP CONSTRAINT menu_price_review_item_status_check;
ALTER TABLE menu_price_review_item
    ADD CONSTRAINT menu_price_review_item_status_check CHECK (status IN ('WAITING', 'ASKED', 'APPROVED', 'REJECTED', 'REPLACED', 'DELETED')),
    -- What it was before, to put it back.
    ADD COLUMN deleted_from VARCHAR(12),
    ADD COLUMN deleted_at TIMESTAMPTZ,
    ADD COLUMN deleted_by VARCHAR(160),
    -- The dish that came off the menu with it. NULL = the menu didn't change.
    ADD COLUMN deleted_menu_item_id BIGINT;
