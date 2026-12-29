-- An admin's change to one dish's cost or profit waits in the same price review as an uploaded menu.
-- The dish is kept by id, so that renaming or moving it before the review is finished never makes a second one.
ALTER TABLE menu_price_review_item ADD COLUMN menu_item_id BIGINT REFERENCES menu_item(id) ON DELETE CASCADE;
CREATE INDEX idx_menu_price_review_item_dish ON menu_price_review_item (menu_item_id) WHERE menu_item_id IS NOT NULL;
