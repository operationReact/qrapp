-- Uploaded supplier bills. AI drafts the details; an expense exists only after a person approves the bill.
-- The file is kept here, not in the public image bucket, because bills are private financial records.
CREATE TABLE expense_bill (
 id BIGSERIAL PRIMARY KEY,
 location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 operator_id BIGINT REFERENCES food_court_operator(id) ON DELETE RESTRICT,
 status VARCHAR(12) NOT NULL DEFAULT 'READING' CHECK (status IN ('READING','REVIEW','FAILED','APPROVED','DISCARDED','VOIDED')),
 file_name VARCHAR(160) NOT NULL,
 content_type VARCHAR(40) NOT NULL,
 file_bytes BYTEA NOT NULL,
 file_hash CHAR(64) NOT NULL,
 page_count INTEGER NOT NULL DEFAULT 1,
 vendor_name VARCHAR(120),
 vendor_gstin VARCHAR(15),
 bill_number VARCHAR(60),
 bill_date DATE,
 category VARCHAR(32),
 total_amount NUMERIC(14,2),
 tax_amount NUMERIC(14,2),
 summary VARCHAR(160),
 line_items TEXT NOT NULL DEFAULT '[]',
 warnings TEXT NOT NULL DEFAULT '[]',
 read_attempts INTEGER NOT NULL DEFAULT 0,
 next_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 read_error VARCHAR(40),
 uploaded_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 reviewed_by BIGINT REFERENCES users(id) ON DELETE RESTRICT,
 reviewed_at TIMESTAMPTZ,
 expense_id BIGINT UNIQUE REFERENCES food_court_operating_expense(id) ON DELETE RESTRICT,
 CONSTRAINT ck_expense_bill_approved CHECK ((status IN ('APPROVED','VOIDED')) = (expense_id IS NOT NULL))
);
-- The same file cannot be recorded twice at a location, unless the earlier one was discarded or voided.
CREATE UNIQUE INDEX uq_expense_bill_file ON expense_bill(location_id, COALESCE(operator_id,0), file_hash) WHERE status NOT IN ('DISCARDED','VOIDED');
CREATE INDEX idx_expense_bill_scope ON expense_bill(location_id, operator_id, status, id DESC);
CREATE INDEX idx_expense_bill_unread ON expense_bill(next_read_at) WHERE status='READING';
