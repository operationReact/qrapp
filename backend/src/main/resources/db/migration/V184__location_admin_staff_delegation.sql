-- Explicit ownership of locally provisioned staff; never adopt existing accounts.
CREATE TABLE location_admin_staff (
 user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
 location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 operator_id BIGINT REFERENCES food_court_operator(id) ON DELETE RESTRICT,
 created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_by BIGINT REFERENCES users(id),
 updated_at TIMESTAMPTZ
);
CREATE INDEX idx_location_admin_staff_scope ON location_admin_staff(location_id,operator_id);
CREATE TABLE location_admin_staff_audit (
 id BIGSERIAL PRIMARY KEY,
 user_id BIGINT NOT NULL REFERENCES location_admin_staff(user_id),
 actor_id BIGINT NOT NULL REFERENCES users(id),
 action VARCHAR(24) NOT NULL CHECK(action IN ('CREATED','ACTIVATED','DEACTIVATED','PASSWORD_RESET')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
