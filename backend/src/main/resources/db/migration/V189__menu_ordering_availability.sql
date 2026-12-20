-- Preserve legacy exclusive dishes; enable both channels for existing available prepared meals.
ALTER TABLE menu_item ADD COLUMN ordering_availability VARCHAR(20) NOT NULL DEFAULT 'REGULAR_ONLY';
UPDATE menu_item SET ordering_availability = 'BOTH'
 WHERE product_type = 'PREPARED_FOOD' AND available = TRUE AND is_hidden = FALSE AND is_deleted = FALSE;
UPDATE menu_item SET ordering_availability = 'PREORDER_ONLY'
 WHERE product_type = 'PREPARED_FOOD' AND tag_id IN (SELECT id FROM tag WHERE name = 'PreOrderOnly');
ALTER TABLE menu_item ADD CONSTRAINT chk_menu_ordering_availability
 CHECK (ordering_availability IN ('REGULAR_ONLY','BOTH','PREORDER_ONLY') AND
 (product_type <> 'RETAIL_PRODUCT' OR ordering_availability = 'REGULAR_ONLY'));
