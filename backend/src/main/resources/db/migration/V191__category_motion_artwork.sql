-- AI-generated layered motion artwork for MRP product categories.
-- motion_artwork        : published JSON manifest (layer URLs, sizes, palette) shown to customers.
-- motion_artwork_draft  : latest admin preview, kept server-side so publishing never trusts client URLs.
ALTER TABLE category ADD COLUMN motion_artwork TEXT;
ALTER TABLE category ADD COLUMN motion_artwork_draft TEXT;
