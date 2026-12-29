-- Bro & Bro pays for offers. Orders settled by percentages were settled on what the customer paid after the discount, so the
-- operator bore part of it. This adds what was taken off, before GST, so a new statement can put it back.
CREATE OR REPLACE VIEW operating_order_commission_review AS
SELECT o.id AS order_id, o.order_number, o.location_id, o.created_at, o.status, o.payment_status,
       a.revision_id, r.operator_id, r.operating_model, r.platform_commission, r.space_commission,
       o.grand_total, o.tax,
       CASE WHEN o.status IN ('COMPLETED','DELIVERED') AND upper(o.payment_status) = 'PAID'
            AND NOT o.pre_order AND o.grand_total IS NOT NULL AND o.tax IS NOT NULL
            AND o.tax >= 0 AND o.grand_total >= o.tax
            AND coalesce(o.refund_amount, 0) = 0
            AND NOT EXISTS (SELECT 1 FROM order_refunds rf WHERE rf.order_id = o.id)
            THEN o.grand_total - o.tax ELSE NULL END AS eligible_sales,
       -- The discount came off prices with GST in them. A free order has no GST to go by, so it uses the 5% on food.
       round(coalesce(o.coupon_discount, 0) * CASE WHEN o.grand_total > 0 THEN (o.grand_total - coalesce(o.tax, 0)) / o.grand_total ELSE 1 / 1.05 END, 2) AS offer_discount
FROM operating_order_attribution a
JOIN orders o ON o.id = a.order_id
JOIN location_operating_model_revision r ON r.id = a.revision_id
WHERE o.location_id = r.location_id;
