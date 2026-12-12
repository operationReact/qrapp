-- Explicit daily roster and attendance, separate from login activation and actual salary payment.
CREATE TABLE location_staff_workday (
 id BIGSERIAL PRIMARY KEY,
 user_id BIGINT NOT NULL REFERENCES location_admin_staff(user_id) ON DELETE RESTRICT,
 location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 operator_id BIGINT REFERENCES food_court_operator(id) ON DELETE RESTRICT,
 work_date DATE NOT NULL,
 shift_start TIME,
 shift_end TIME,
 attendance_status VARCHAR(20) NOT NULL CHECK(attendance_status IN ('UNMARKED','PRESENT','HALF_DAY','ABSENT','PAID_LEAVE','UNPAID_LEAVE','WEEKLY_OFF')),
 daily_rate NUMERIC(12,2) CHECK(daily_rate >= 0),
 note VARCHAR(240),
 updated_by BIGINT NOT NULL REFERENCES users(id),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(user_id,work_date),
 CHECK((shift_start IS NULL AND shift_end IS NULL) OR (shift_start IS NOT NULL AND shift_end IS NOT NULL AND shift_end > shift_start))
);
CREATE INDEX idx_location_staff_workday_period ON location_staff_workday(location_id,operator_id,work_date);
CREATE TABLE location_staff_workday_audit (
 id BIGSERIAL PRIMARY KEY,
 workday_id BIGINT NOT NULL REFERENCES location_staff_workday(id) ON DELETE RESTRICT,
 actor_id BIGINT NOT NULL REFERENCES users(id),
 before_state JSONB,
 after_state JSONB NOT NULL,
 recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
