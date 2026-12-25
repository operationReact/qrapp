-- The customer says they paid; the team confirms the money arrived.
ALTER TABLE party_orders
    ADD COLUMN advance_claimed_at TIMESTAMPTZ,
    ADD COLUMN balance_claimed_at TIMESTAMPTZ;

-- Photos the team adds together form one post, known by its first photo.
ALTER TABLE hall_of_happiness_photos
    ADD COLUMN joins_photo_id BIGINT REFERENCES hall_of_happiness_photos(id) ON DELETE SET NULL;
CREATE INDEX idx_hall_photo_joins ON hall_of_happiness_photos (joins_photo_id) WHERE joins_photo_id IS NOT NULL;
