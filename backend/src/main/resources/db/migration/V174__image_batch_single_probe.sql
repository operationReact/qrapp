-- A single explicit diagnostic attempt does not resume a paused queue.
ALTER TABLE menu_image_batch ADD COLUMN diagnostic_requested BOOLEAN NOT NULL DEFAULT false;
