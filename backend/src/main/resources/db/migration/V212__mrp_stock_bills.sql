-- Bills for packed products bought to resell. GST on them is taken off the GST collected on MRP sales,
-- but only when the buyer's own GST number is on the bill, which the person approving it confirms.
ALTER TABLE food_court_operating_expense DROP CONSTRAINT IF EXISTS food_court_operating_expense_category_check;
ALTER TABLE food_court_operating_expense ADD CONSTRAINT food_court_operating_expense_category_check
 CHECK (category IN ('INGREDIENTS','MRP_STOCK','PACKAGING','SALARIES','UTILITIES','RENT','MAINTENANCE','TRANSPORT','COMMISSION','OTHER'));
ALTER TABLE expense_bill
 ADD COLUMN buyer_gstin VARCHAR(15),
 ADD COLUMN gst_credit BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN stocked_at TIMESTAMPTZ,
 ADD CONSTRAINT ck_expense_bill_credit CHECK (NOT gst_credit OR (category = 'MRP_STOCK' AND tax_amount IS NOT NULL AND tax_amount > 0));
CREATE INDEX idx_expense_bill_credit ON expense_bill(bill_date) WHERE gst_credit;
