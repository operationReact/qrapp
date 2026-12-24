-- Customers can hide everything a particular customer shares in Hall of Happiness.
CREATE TABLE IF NOT EXISTS hall_of_happiness_blocks (
    user_id         BIGINT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_user_id BIGINT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, blocked_user_id),
    CHECK (user_id <> blocked_user_id)
);

-- Kept only so Sign in with Apple can be revoked when the customer deletes their account.
CREATE TABLE IF NOT EXISTS apple_sign_in_tokens (
    user_id       BIGINT        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    client_id     VARCHAR(255)  NOT NULL,
    refresh_token VARCHAR(2048) NOT NULL,
    updated_at    TIMESTAMP     NOT NULL DEFAULT NOW()
);
