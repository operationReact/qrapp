-- Optional attribution metadata. Existing orders remain unattributed.
ALTER TABLE order_item ADD COLUMN IF NOT EXISTS recommendation_reference VARCHAR(36);
CREATE INDEX IF NOT EXISTS idx_order_item_recommendation_reference
    ON order_item(recommendation_reference) WHERE recommendation_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rec_accepted_reference
    ON rec_interaction(restaurant_id, customer_id, session_id)
    WHERE interaction_type = 'ACCEPTED' AND customer_id IS NOT NULL;
