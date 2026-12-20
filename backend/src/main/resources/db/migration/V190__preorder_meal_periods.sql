-- Meal periods (Breakfast, Lunch, ...) a dish can be pre-ordered for.
-- Comma-separated period ids from the location's pre-order meal periods; NULL = served in every period.
ALTER TABLE menu_item ADD COLUMN preorder_meal_periods VARCHAR(255);
