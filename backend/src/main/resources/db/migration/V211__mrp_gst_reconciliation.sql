CREATE TABLE mrp_gst_reconciliation (
 id BIGSERIAL PRIMARY KEY,
 location_id BIGINT NOT NULL REFERENCES locations(id),
 buyer_gstin VARCHAR(15) NOT NULL,
 statement_period DATE NOT NULL CHECK(EXTRACT(DAY FROM statement_period)=1),
 source_sha256 CHAR(64) NOT NULL,
 result_json TEXT NOT NULL,
 created_by BIGINT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_mrp_gst_reconciliation_latest ON mrp_gst_reconciliation(location_id,buyer_gstin,statement_period,id DESC);
CREATE INDEX idx_mrp_purchase_buyer ON mrp_purchase_receipt(location_id,buyer_gstin,invoice_date);
