-- An operator's uploaded menu, kept while Bro & Bro checks each cost and profit. Nothing here is on the menu until it is put live.
CREATE TABLE menu_price_review (
    id BIGSERIAL PRIMARY KEY,
    location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
    file_name VARCHAR(200) NOT NULL,
    -- WAITING: not answered yet. SENT: changes emailed to the operator. LIVE: put on the menu. CLOSED: put away, menu unchanged.
    status VARCHAR(12) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'SENT', 'LIVE', 'CLOSED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by VARCHAR(160) NOT NULL,
    sent_at TIMESTAMPTZ,
    sent_to VARCHAR(254),
    finished_at TIMESTAMPTZ,
    finished_by VARCHAR(160)
);
CREATE INDEX idx_menu_price_review_location ON menu_price_review (location_id, id DESC);

CREATE TABLE menu_price_review_item (
    id BIGSERIAL PRIMARY KEY,
    review_id BIGINT NOT NULL REFERENCES menu_price_review(id) ON DELETE CASCADE,
    row_number INTEGER NOT NULL,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(255) NOT NULL,
    -- The whole uploaded row as JSON, so that putting it live is the same as uploading it.
    details TEXT NOT NULL,
    cost NUMERIC(10,2) NOT NULL CHECK (cost > 0),
    profit_percent NUMERIC(6,2) NOT NULL CHECK (profit_percent >= 0 AND profit_percent <= 1000),
    -- What Bro & Bro suggests instead. NULL = no change.
    suggested_cost NUMERIC(10,2) CHECK (suggested_cost > 0),
    suggested_profit_percent NUMERIC(6,2) CHECK (suggested_profit_percent >= 0 AND suggested_profit_percent <= 1000),
    -- Set only when the price was chosen by hand. NULL = worked out from the cost and profit.
    selling_price NUMERIC(10,2) CHECK (selling_price > 0),
    note VARCHAR(500),
    UNIQUE (review_id, row_number)
);
