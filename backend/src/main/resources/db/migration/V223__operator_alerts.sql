-- Alerts on an operator's phone or computer, sent through their browser (Web Push). The key pair identifies Bro & Bro to the browser makers;
-- the server makes it once, on first use.
CREATE TABLE web_push_key (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    public_key VARCHAR(100) NOT NULL,
    private_key VARCHAR(100) NOT NULL
);
CREATE TABLE web_push_subscription (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint VARCHAR(1000) NOT NULL UNIQUE,
    p256dh VARCHAR(100) NOT NULL,
    auth VARCHAR(40) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_web_push_subscription_user ON web_push_subscription (user_id, id DESC);
-- Whether the operator was reached about a party, so that Bro & Bro knows when to call instead.
ALTER TABLE party_operator_bid
    ADD COLUMN email_status VARCHAR(12) CHECK (email_status IN ('SENT', 'FAILED', 'NO_ADDRESS')),
    ADD COLUMN alerted_devices INTEGER,
    ADD COLUMN alerted_at TIMESTAMPTZ;
