-- Owner-only central expenses, kept separate from existing location expense and payroll records.
CREATE TABLE owner_accounting_expense (
 id BIGSERIAL PRIMARY KEY,
 expense_date DATE NOT NULL,
 payee VARCHAR(160) NOT NULL,
 reference VARCHAR(160) NOT NULL,
 category VARCHAR(32) NOT NULL CHECK (category IN ('TECHNOLOGY','MARKETING','PROFESSIONAL','RENT','PAYROLL','UTILITIES','BANK','EQUIPMENT','OTHER')),
 amount NUMERIC(14,2) NOT NULL CHECK(amount>0),
 purpose VARCHAR(500) NOT NULL,
 attachment_name VARCHAR(160),
 attachment_type VARCHAR(40),
 attachment_bytes BYTEA,
 attachment_hash CHAR(64),
 created_by BIGINT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 voided_at TIMESTAMPTZ,
 voided_by BIGINT REFERENCES users(id),
 void_reason VARCHAR(240),
 CHECK ((attachment_bytes IS NULL AND attachment_name IS NULL AND attachment_hash IS NULL AND attachment_type IS NULL)
     OR (attachment_bytes IS NOT NULL AND attachment_name IS NOT NULL AND attachment_hash IS NOT NULL AND attachment_type IS NOT NULL)),
 CHECK ((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL) OR
        (voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE UNIQUE INDEX uq_owner_expense_reference ON owner_accounting_expense(lower(trim(payee)), lower(trim(reference))) WHERE voided_at IS NULL;
CREATE UNIQUE INDEX uq_owner_expense_file ON owner_accounting_expense(attachment_hash) WHERE attachment_hash IS NOT NULL AND voided_at IS NULL;
CREATE INDEX idx_owner_expense_date ON owner_accounting_expense(expense_date DESC,id DESC);
CREATE TABLE owner_accounting_expense_review (
 id BIGSERIAL PRIMARY KEY,
 expense_id BIGINT NOT NULL REFERENCES owner_accounting_expense(id),
 treatment VARCHAR(30) NOT NULL CHECK(treatment IN ('OPERATING','CAPITAL','INVENTORY','NON_DEDUCTIBLE','REVIEW_REQUIRED')),
 evidence VARCHAR(500) NOT NULL,
 reviewed_by BIGINT NOT NULL REFERENCES users(id),
 reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_owner_expense_review ON owner_accounting_expense_review(expense_id,id DESC);
CREATE TABLE owner_income_tax_estimate (
 id BIGSERIAL PRIMARY KEY,
 tax_year INT NOT NULL CHECK(tax_year IN (2025,2026)),
 book_profit NUMERIC(19,2) NOT NULL,
 add_back NUMERIC(19,2) NOT NULL CHECK(add_back>=0),
 deduction NUMERIC(19,2) NOT NULL CHECK(deduction>=0),
 advance_paid NUMERIC(19,2) NOT NULL CHECK(advance_paid>=0),
 taxable_profit NUMERIC(19,2) NOT NULL CHECK(taxable_profit>=0),
 estimated_tax NUMERIC(19,2) NOT NULL CHECK(estimated_tax>=0),
 evidence VARCHAR(500) NOT NULL,
 created_by BIGINT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
