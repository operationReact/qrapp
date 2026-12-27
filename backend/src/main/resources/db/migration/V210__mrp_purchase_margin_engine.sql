CREATE TABLE mrp_purchase_receipt (
 id BIGSERIAL PRIMARY KEY, location_id BIGINT NOT NULL REFERENCES locations(id),
 supplier VARCHAR(120) NOT NULL, supplier_gstin VARCHAR(15), buyer_gstin VARCHAR(15),
 invoice_number VARCHAR(80) NOT NULL, invoice_date DATE NOT NULL,
 invoice_total NUMERIC(19,2) NOT NULL CHECK(invoice_total > 0),
 file_name VARCHAR(160), file_type VARCHAR(40), file_bytes BYTEA, file_hash VARCHAR(64),
 created_by BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_mrp_purchase_invoice ON mrp_purchase_receipt(location_id,lower(coalesce(supplier_gstin,supplier)),lower(invoice_number),invoice_date);
CREATE UNIQUE INDEX uq_mrp_purchase_file ON mrp_purchase_receipt(location_id,file_hash) WHERE file_hash IS NOT NULL;
CREATE TABLE mrp_purchase_batch (
 id BIGSERIAL PRIMARY KEY, receipt_id BIGINT NOT NULL REFERENCES mrp_purchase_receipt(id),
 location_product_id BIGINT NOT NULL REFERENCES location_product(id), batch_code VARCHAR(80) NOT NULL,
 expiry_date DATE, quantity BIGINT NOT NULL CHECK(quantity>0), remaining BIGINT NOT NULL CHECK(remaining>=0 AND remaining<=quantity),
 gross_cost NUMERIC(19,2) NOT NULL CHECK(gross_cost>0), input_tax NUMERIC(19,2) NOT NULL CHECK(input_tax>=0 AND input_tax<=gross_cost),
 hsn VARCHAR(20) NOT NULL, itc_status VARCHAR(12) NOT NULL DEFAULT 'PENDING' CHECK(itc_status IN ('PENDING','ELIGIBLE','INELIGIBLE')),
 itc_evidence VARCHAR(200), itc_reviewed_by BIGINT, itc_reviewed_at TIMESTAMPTZ
);
CREATE INDEX idx_mrp_batch_assignment ON mrp_purchase_batch(location_product_id,expiry_date,id) WHERE remaining>0;
CREATE TABLE mrp_sale_cost (
 order_item_id BIGINT PRIMARY KEY REFERENCES order_item(id), location_product_id BIGINT NOT NULL REFERENCES location_product(id),
 quantity BIGINT NOT NULL CHECK(quantity>0), status VARCHAR(20) NOT NULL CHECK(status IN ('ALLOCATED','UNVERIFIED_STOCK')),
 tax_verified BOOLEAN NOT NULL, reversed BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE mrp_sale_batch (
 order_item_id BIGINT NOT NULL REFERENCES mrp_sale_cost(order_item_id), batch_id BIGINT NOT NULL REFERENCES mrp_purchase_batch(id),
 quantity BIGINT NOT NULL CHECK(quantity>0), PRIMARY KEY(order_item_id,batch_id)
);
CREATE TABLE mrp_margin_terms (
 location_id BIGINT NOT NULL REFERENCES locations(id), effective_date DATE NOT NULL,
 operator_pct NUMERIC(5,2) NOT NULL CHECK(operator_pct BETWEEN 0 AND 100),
 venue_pct NUMERIC(5,2) NOT NULL CHECK(venue_pct BETWEEN 0 AND 100),
 platform_pct NUMERIC(5,2) NOT NULL CHECK(platform_pct BETWEEN 0 AND 100),
 reference VARCHAR(200) NOT NULL, created_by BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(location_id,effective_date), CHECK(operator_pct+venue_pct+platform_pct=100)
);
