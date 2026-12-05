-- Durable, location-scoped image generation queue; no paid work is started by migration.
CREATE TABLE menu_image_batch (
 id BIGSERIAL PRIMARY KEY,
 location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
 state VARCHAR(20) NOT NULL CHECK (state IN ('RUNNING','PAUSED','COMPLETED','CANCELLED')),
 reason TEXT,
 model VARCHAR(120) NOT NULL,
 quality VARCHAR(30) NOT NULL,
 image_size VARCHAR(30) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX menu_image_batch_one_active_location ON menu_image_batch(location_id) WHERE state IN ('RUNNING','PAUSED');
CREATE TABLE menu_image_batch_item (
 id BIGSERIAL PRIMARY KEY,
 batch_id BIGINT NOT NULL REFERENCES menu_image_batch(id) ON DELETE CASCADE,
 menu_item_id BIGINT NOT NULL,
 item_name TEXT NOT NULL,
 state VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','RUNNING','WAITING','DONE','FAILED','SKIPPED','CANCELLED')),
 attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 started_at TIMESTAMPTZ,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 message TEXT,
 image_url TEXT,
 UNIQUE(batch_id,menu_item_id)
);
CREATE INDEX menu_image_batch_item_queue ON menu_image_batch_item(state,next_attempt_at,batch_id,id);
CREATE UNIQUE INDEX menu_image_batch_single_running ON menu_image_batch_item ((1)) WHERE state='RUNNING';
CREATE TABLE menu_image_batch_gate (
 id INTEGER PRIMARY KEY CHECK(id=1),
 next_request_at TIMESTAMPTZ NOT NULL
);
INSERT INTO menu_image_batch_gate(id,next_request_at) VALUES(1,now());
