CREATE TABLE image_spend_event (
 id BIGSERIAL PRIMARY KEY,
 location_id BIGINT,
 operation VARCHAR(60) NOT NULL,
 subject_id BIGINT,
 batch_id BIGINT,
 model VARCHAR(120) NOT NULL,
 quality VARCHAR(30),
 image_size VARCHAR(30),
 state VARCHAR(20) NOT NULL CHECK(state IN ('STARTED','RESPONDED','REJECTED','UNKNOWN')),
 input_tokens INTEGER,
 output_tokens INTEGER,
 total_tokens INTEGER,
 text_input_tokens INTEGER,
 image_input_tokens INTEGER,
 output_estimate_usd NUMERIC(18,8),
 started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 finished_at TIMESTAMPTZ
);
CREATE INDEX image_spend_event_location_time ON image_spend_event(location_id,started_at);
CREATE INDEX image_spend_event_batch ON image_spend_event(batch_id);
CREATE TABLE cost_tracking_coverage (id INTEGER PRIMARY KEY CHECK(id=1), started_at TIMESTAMPTZ NOT NULL DEFAULT now());
INSERT INTO cost_tracking_coverage(id) VALUES(1);
