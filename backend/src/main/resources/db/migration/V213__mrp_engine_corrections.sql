-- GST rates printed on suppliers' bills for packed products. Food keeps GST_5_INTRA.
INSERT INTO tax_profile (code, name, tax_type, gst_rate, cgst_rate, sgst_rate, igst_rate, active, effective_from, itc_eligible) VALUES
 ('GST_0', 'GST 0% (exempt)', 'NONE', 0, 0, 0, 0, TRUE, CURRENT_DATE, FALSE),
 ('GST_18_INTRA', 'GST 18% (9% CGST + 9% SGST)', 'INTRA_STATE', 18, 9, 9, 0, TRUE, CURRENT_DATE, TRUE),
 ('GST_40_INTRA', 'GST 40% (20% CGST + 20% SGST)', 'INTRA_STATE', 40, 20, 20, 0, TRUE, CURRENT_DATE, TRUE)
ON CONFLICT (code) DO NOTHING;

-- A real bill also carries delivery fees and things that are not for sale. A wrong entry can be undone, never deleted.
ALTER TABLE mrp_purchase_receipt
 ADD COLUMN other_amount NUMERIC(19,2) NOT NULL DEFAULT 0 CHECK (other_amount >= 0),
 ADD COLUMN other_tax NUMERIC(19,2) NOT NULL DEFAULT 0 CHECK (other_tax >= 0 AND other_tax <= other_amount),
 ADD COLUMN added_stock BOOLEAN NOT NULL DEFAULT TRUE,
 ADD COLUMN cancelled_at TIMESTAMPTZ,
 ADD COLUMN cancelled_by BIGINT;
DROP INDEX uq_mrp_purchase_invoice;
DROP INDEX uq_mrp_purchase_file;
CREATE UNIQUE INDEX uq_mrp_purchase_invoice ON mrp_purchase_receipt(location_id,lower(coalesce(supplier_gstin,supplier)),lower(invoice_number),invoice_date) WHERE cancelled_at IS NULL;
CREATE UNIQUE INDEX uq_mrp_purchase_file ON mrp_purchase_receipt(location_id,file_hash) WHERE file_hash IS NOT NULL AND cancelled_at IS NULL;
-- One supplier bill can be claimed once in the whole company, not once per location.
CREATE UNIQUE INDEX uq_mrp_purchase_gst_invoice ON mrp_purchase_receipt(supplier_gstin,lower(invoice_number),invoice_date) WHERE supplier_gstin IS NOT NULL AND cancelled_at IS NULL;

-- Units damaged, expired or missing leave the batch too; otherwise its cost can never be matched to sales again.
ALTER TABLE mrp_purchase_batch ADD COLUMN written_off BIGINT NOT NULL DEFAULT 0 CHECK (written_off >= 0 AND written_off + remaining <= quantity);
CREATE INDEX idx_mrp_batch_receipt ON mrp_purchase_batch(receipt_id);
CREATE INDEX idx_mrp_sale_batch_batch ON mrp_sale_batch(batch_id);

CREATE TABLE mrp_itc_review (
 id BIGSERIAL PRIMARY KEY, batch_id BIGINT NOT NULL REFERENCES mrp_purchase_batch(id),
 old_status VARCHAR(12) NOT NULL, new_status VARCHAR(12) NOT NULL, evidence VARCHAR(200) NOT NULL,
 reviewed_by BIGINT NOT NULL, reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_mrp_itc_review_batch ON mrp_itc_review(batch_id, id);

-- Tax on a bill that carries no GST number for the buyer or the seller can never be claimed.
UPDATE mrp_purchase_batch b SET itc_status = 'INELIGIBLE', itc_evidence = 'No buyer or supplier GST number on the bill'
FROM mrp_purchase_receipt r WHERE r.id = b.receipt_id AND b.itc_status = 'PENDING' AND (r.buyer_gstin IS NULL OR r.supplier_gstin IS NULL);
