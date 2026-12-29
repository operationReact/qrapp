-- Bro & Bro asks one or more operators for a price on a party, gives the party to one of them, and pays them the agreed price.
-- One row per food court asked. ASKED: no price yet. PRICED: they sent one. CHOSEN: we gave them the party at agreed_price and
-- they have not answered. ACCEPTED: they will do it. DELIVERED: they say it is done. DECLINED: they said no. CLOSED: not theirs.
CREATE TABLE party_operator_bid (
    id BIGSERIAL PRIMARY KEY,
    party_order_id BIGINT NOT NULL REFERENCES party_orders(id) ON DELETE CASCADE,
    location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
    operator_id BIGINT REFERENCES food_court_operator(id) ON DELETE RESTRICT,
    status VARCHAR(12) NOT NULL CHECK (status IN ('ASKED', 'PRICED', 'CHOSEN', 'ACCEPTED', 'DELIVERED', 'DECLINED', 'CLOSED')),
    our_note VARCHAR(1000),
    reply_by TIMESTAMPTZ,
    price NUMERIC(12,2) CHECK (price > 0),
    operator_note VARCHAR(1000),
    agreed_price NUMERIC(12,2) CHECK (agreed_price > 0),
    reason VARCHAR(1000),
    paid_amount NUMERIC(12,2) CHECK (paid_amount > 0),
    paid_reference VARCHAR(200),
    asked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    priced_at TIMESTAMPTZ,
    chosen_at TIMESTAMPTZ,
    accepted_at TIMESTAMPTZ,
    accepted_by VARCHAR(160),
    delivered_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,
    paid_by VARCHAR(160),
    created_by VARCHAR(160) NOT NULL,
    UNIQUE (party_order_id, location_id),
    CHECK (status NOT IN ('CHOSEN', 'ACCEPTED', 'DELIVERED') OR agreed_price IS NOT NULL)
);
-- A party is never given to two operators at once.
CREATE UNIQUE INDEX uq_party_operator_bid_given ON party_operator_bid (party_order_id) WHERE status IN ('CHOSEN', 'ACCEPTED', 'DELIVERED');
CREATE INDEX idx_party_operator_bid_location ON party_operator_bid (location_id, status);
