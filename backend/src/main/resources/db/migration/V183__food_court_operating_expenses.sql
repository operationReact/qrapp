-- Local operating expenses, separate from platform infrastructure and property rent ledgers.
CREATE TABLE food_court_operating_expense (
 id BIGSERIAL PRIMARY KEY,
 location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 operator_id BIGINT REFERENCES food_court_operator(id) ON DELETE RESTRICT,
 expense_date DATE NOT NULL,
 category VARCHAR(32) NOT NULL CHECK (category IN ('INGREDIENTS','PACKAGING','SALARIES','UTILITIES','RENT','MAINTENANCE','TRANSPORT','COMMISSION','OTHER')),
 amount NUMERIC(14,2) NOT NULL CHECK(amount > 0),
 description VARCHAR(240) NOT NULL CHECK(length(trim(description)) > 0),
 created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 voided_at TIMESTAMPTZ,
 voided_by BIGINT REFERENCES users(id) ON DELETE RESTRICT,
 void_reason VARCHAR(240),
 CONSTRAINT ck_operating_expense_void CHECK ((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL) OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND length(trim(void_reason)) > 0))
);
CREATE INDEX idx_fc_operating_expense_scope ON food_court_operating_expense(location_id,operator_id,expense_date DESC,id DESC);
