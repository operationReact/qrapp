-- Help desk: customer complaints and support requests, each a conversation with staff.
CREATE TABLE IF NOT EXISTS support_tickets (
    id                       BIGSERIAL    PRIMARY KEY,
    ticket_type              VARCHAR(20)  NOT NULL CHECK (ticket_type IN ('COMPLAINT', 'SUPPORT')),
    category                 VARCHAR(40)  NOT NULL,
    subject                  VARCHAR(140) NOT NULL,
    status                   VARCHAR(30)  NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'IN_PROGRESS', 'WAITING_ON_CUSTOMER', 'RESOLVED', 'CLOSED')),
    priority                 VARCHAR(10)  NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('NORMAL', 'HIGH')),
    user_id                  BIGINT       NOT NULL REFERENCES users(id),
    customer_name            VARCHAR(160),
    customer_phone           VARCHAR(40),
    location_id              BIGINT       REFERENCES locations(id),
    order_id                 BIGINT       REFERENCES orders(id),
    created_at               TIMESTAMP    NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMP    NOT NULL DEFAULT NOW(),
    resolved_at              TIMESTAMP,
    last_staff_message_at    TIMESTAMP,
    customer_seen_at         TIMESTAMP,
    last_customer_message_at TIMESTAMP,
    staff_seen_at            TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_queue ON support_tickets (location_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_order ON support_tickets (order_id);

CREATE TABLE IF NOT EXISTS support_ticket_messages (
    id           BIGSERIAL     PRIMARY KEY,
    ticket_id    BIGINT        NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    author_type  VARCHAR(10)   NOT NULL CHECK (author_type IN ('CUSTOMER', 'STAFF', 'SYSTEM')),
    author_name  VARCHAR(160),
    body         VARCHAR(2000) NOT NULL,
    created_at   TIMESTAMP     NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket ON support_ticket_messages (ticket_id, created_at);
