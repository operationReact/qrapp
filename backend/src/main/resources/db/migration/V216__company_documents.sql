-- Bro & Bro's own papers and the people who sign for it. Super admins only.
-- Files stay here, not in the public image bucket, because they include identity cards and bank papers.
CREATE TABLE company_director (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    title VARCHAR(120) NOT NULL,
    signature BYTEA,
    -- Set when the director has agreed that the company may use this signature.
    agreed_at TIMESTAMPTZ,
    agreed_by VARCHAR(160),
    signs BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by VARCHAR(160) NOT NULL,
    CONSTRAINT ck_company_director_signs CHECK (NOT signs OR (signature IS NOT NULL AND agreed_at IS NOT NULL))
);
-- One director signs invoices and agreements at a time.
CREATE UNIQUE INDEX uq_company_director_signs ON company_director(signs) WHERE signs;
CREATE TABLE company_document (
    id BIGSERIAL PRIMARY KEY,
    category VARCHAR(20) NOT NULL CHECK (category IN ('IDENTITY','REGISTRATION','TAX','LICENCE','BANK','AGREEMENT','OTHER')),
    title VARCHAR(160) NOT NULL,
    director_id BIGINT REFERENCES company_director(id) ON DELETE SET NULL,
    expires_on DATE,
    file_name VARCHAR(160) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    size_bytes INTEGER NOT NULL,
    file_bytes BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by VARCHAR(160) NOT NULL
);
CREATE INDEX idx_company_document_category ON company_document(category, id DESC);
