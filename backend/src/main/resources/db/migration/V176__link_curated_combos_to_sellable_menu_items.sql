ALTER TABLE combos ADD COLUMN sellable_menu_item_id BIGINT REFERENCES menu_item(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX uq_combo_sellable_menu_item ON combos(sellable_menu_item_id) WHERE deleted_at IS NULL AND sellable_menu_item_id IS NOT NULL;
