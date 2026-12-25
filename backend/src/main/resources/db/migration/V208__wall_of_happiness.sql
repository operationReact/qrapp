-- Wall of Happiness by Bro & Bro: a customer's party photos form one post that others can love and book from.
ALTER TABLE hall_of_happiness_submissions
    ADD COLUMN title VARCHAR(80),
    -- The host agreed to show what was served and the price per guest.
    ADD COLUMN show_menu BOOLEAN NOT NULL DEFAULT FALSE;

-- A post is known by its first photo's id, which never changes.
CREATE TABLE wall_likes (
    post_id    BIGINT    NOT NULL REFERENCES hall_of_happiness_photos(id) ON DELETE CASCADE,
    user_id    BIGINT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, user_id)
);

-- One row for each signed-in person who saw a post, and whether they tapped to book the same party.
CREATE TABLE wall_views (
    post_id      BIGINT    NOT NULL REFERENCES hall_of_happiness_photos(id) ON DELETE CASCADE,
    user_id      BIGINT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    first_seen   TIMESTAMP NOT NULL DEFAULT now(),
    booked_tap   TIMESTAMP,
    PRIMARY KEY (post_id, user_id)
);

-- MENU is priced per guest, EXTRA once per party.
CREATE TABLE party_menu (
    id         BIGSERIAL      PRIMARY KEY,
    kind       VARCHAR(10)    NOT NULL CHECK (kind IN ('MENU', 'EXTRA')),
    name       VARCHAR(80)    NOT NULL,
    dishes     VARCHAR(500)   NOT NULL DEFAULT '',
    price      NUMERIC(10, 2) NOT NULL CHECK (price > 0),
    active     BOOLEAN        NOT NULL DEFAULT FALSE,
    sort_order INTEGER        NOT NULL DEFAULT 0,
    updated_at TIMESTAMP      NOT NULL DEFAULT now(),
    updated_by VARCHAR(100)
);

-- Starting points only. Customers see nothing until someone checks the price and switches it on.
INSERT INTO party_menu (kind, name, dishes, price, sort_order) VALUES
    ('MENU', 'Snack box', 'Samosa, Sandwich, Cold drink', 129, 1),
    ('MENU', 'Party meal', 'Biryani, Starter, Sweet', 249, 2),
    ('MENU', 'Grand feast', 'Two biryanis, Three starters, Two sweets', 399, 3),
    ('EXTRA', 'Birthday cake', '', 1200, 1),
    ('EXTRA', 'Live dosa counter', '', 3500, 2),
    ('EXTRA', 'Decoration', '', 4500, 3),
    ('EXTRA', 'Photographer', '', 5000, 4);

ALTER TABLE party_orders
    ADD COLUMN quoted_total NUMERIC(12, 2),
    ADD COLUMN inspired_by_post_id BIGINT REFERENCES hall_of_happiness_photos(id) ON DELETE SET NULL,
    -- What the host of that post was promised when this party was booked.
    ADD COLUMN wall_reward_amount NUMERIC(10, 2),
    ADD COLUMN wall_reward_paid_at TIMESTAMP,
    ADD COLUMN wall_reward_paid_by VARCHAR(100);
CREATE INDEX idx_party_orders_inspired_by ON party_orders (inspired_by_post_id) WHERE inspired_by_post_id IS NOT NULL;

INSERT INTO app_settings (key, value, description) VALUES
    ('wall_reward_amount', '0', 'Wallet money for a host when their Wall of Happiness post brings a party. 0 is off.')
ON CONFLICT (key) DO NOTHING;
