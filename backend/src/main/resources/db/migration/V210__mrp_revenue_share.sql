-- Packed (MRP) products have their own share, separate from cooked food.
-- mrp_seller is whoever buys the stock: the name on the supplier's bill. That party owns the GST on the sale.
--   OPERATOR: the operator keeps the sale and its GST; mrp_commission is Bro & Bro's share.
--   COMPANY:  Bro & Bro keeps the sale and its GST; mrp_commission is the operator's fee for selling it.
-- NULL means not agreed yet: orders keep the food rates on everything, exactly as before this change.
ALTER TABLE location_operating_model_revision
 ADD COLUMN mrp_seller VARCHAR(12),
 ADD COLUMN mrp_commission NUMERIC(5,2),
 ADD CONSTRAINT ck_operating_mrp_terms CHECK (
  (mrp_seller IS NULL AND mrp_commission IS NULL)
  OR (operating_model = 'OPERATOR_MANAGED' AND mrp_seller IN ('OPERATOR','COMPANY') AND mrp_commission IS NOT NULL AND mrp_commission BETWEEN 0 AND 100));

ALTER TABLE food_court_operator ADD COLUMN gstin VARCHAR(15), ADD COLUMN business_address VARCHAR(1000);

-- One place for the split of an order. Rates are those agreed when the order was placed.
CREATE OR REPLACE VIEW operating_order_commission_review AS
WITH base AS (
 SELECT o.id AS order_id, o.order_number, o.location_id, o.created_at, o.status, o.payment_status,
        a.revision_id, r.operator_id, r.operating_model, r.platform_commission, r.space_commission,
        o.grand_total, o.tax,
        CASE WHEN o.status IN ('COMPLETED','DELIVERED') AND upper(o.payment_status) = 'PAID'
             AND NOT o.pre_order AND o.grand_total IS NOT NULL AND o.tax IS NOT NULL
             AND o.tax >= 0 AND o.grand_total >= o.tax
             AND coalesce(o.refund_amount, 0) = 0
             AND NOT EXISTS (SELECT 1 FROM order_refunds rf WHERE rf.order_id = o.id)
             THEN o.grand_total - o.tax ELSE NULL END AS eligible_sales,
        r.mrp_seller, r.mrp_commission, m.sales AS mrp_sales, m.tax AS mrp_tax
 FROM operating_order_attribution a
 JOIN orders o ON o.id = a.order_id
 JOIN location_operating_model_revision r ON r.id = a.revision_id
 CROSS JOIN LATERAL (
  SELECT coalesce(sum(oi.total_customer_price - oi.total_tax), 0) AS sales, coalesce(sum(oi.total_tax), 0) AS tax
  FROM order_item oi JOIN menu_item mi ON mi.id = oi.item_id
  WHERE oi.order_id = o.id AND mi.product_type = 'RETAIL_PRODUCT' AND oi.total_customer_price IS NOT NULL AND oi.total_tax IS NOT NULL
 ) m
 WHERE o.location_id = r.location_id
), shared AS (
 SELECT b.*, b.eligible_sales - CASE WHEN b.mrp_seller IS NULL THEN 0 ELSE b.mrp_sales END AS food_sales FROM base b
), charged AS (
 SELECT s.*, round(s.food_sales * s.platform_commission / 100, 2) AS app_commission,
        round(s.food_sales * s.space_commission / 100, 2) AS space_commission_amount,
        CASE WHEN s.eligible_sales IS NULL THEN NULL WHEN s.mrp_seller = 'OPERATOR' THEN round(s.mrp_sales * s.mrp_commission / 100, 2) ELSE 0 END AS mrp_share,
        CASE WHEN s.eligible_sales IS NULL THEN NULL WHEN s.mrp_seller = 'COMPANY' THEN round(s.mrp_sales * s.mrp_commission / 100, 2) ELSE 0 END AS mrp_handling
 FROM shared s
)
SELECT order_id, order_number, location_id, created_at, status, payment_status, revision_id, operator_id, operating_model,
       platform_commission, space_commission, grand_total, tax, eligible_sales,
       mrp_seller, mrp_commission, mrp_sales, mrp_tax, food_sales, app_commission, space_commission_amount, mrp_share, mrp_handling,
       -- What the operator is owed before payment fees, GST on our fees and TCS. GST on food stays with Bro & Bro, who pays it;
       -- GST on the operator's own packed products goes back to the operator, who pays it.
       food_sales - app_commission - space_commission_amount - mrp_share + mrp_handling
        + CASE WHEN mrp_seller = 'OPERATOR' THEN mrp_sales + mrp_tax ELSE 0 END AS operator_due
FROM charged;

-- Drafts freeze the same figures. Earlier lines keep their amounts: the new columns are zero for them.
ALTER TABLE operator_settlement_draft_line
 ADD COLUMN mrp_seller VARCHAR(12),
 ADD COLUMN mrp_sales NUMERIC(19,2) NOT NULL DEFAULT 0,
 ADD COLUMN mrp_tax NUMERIC(19,2) NOT NULL DEFAULT 0,
 ADD COLUMN mrp_share NUMERIC(19,2) NOT NULL DEFAULT 0,
 ADD COLUMN mrp_handling NUMERIC(19,2) NOT NULL DEFAULT 0;
ALTER TABLE operator_settlement_draft_line ADD COLUMN operator_due NUMERIC(19,2) GENERATED ALWAYS AS (
 eligible_sales - app_commission - space_commission - mrp_share + mrp_handling
  + CASE mrp_seller WHEN 'OPERATOR' THEN mrp_tax WHEN 'COMPANY' THEN -mrp_sales ELSE 0 END) STORED;
