-- Append-only, evidence-backed internal reviews. Never initiates payments or posts duplicate expenses.
CREATE TABLE location_financial_review (
 id BIGSERIAL PRIMARY KEY, location_id BIGINT NOT NULL REFERENCES locations(id),
 operator_id BIGINT REFERENCES food_court_operator(id),
 period_from DATE NOT NULL, period_to DATE NOT NULL CHECK(period_to>=period_from),
 net_sales NUMERIC(19,2) NOT NULL, cost_of_sales NUMERIC(19,2) NOT NULL CHECK(cost_of_sales>=0),
 wastage NUMERIC(19,2) NOT NULL CHECK(wastage>=0), commissions NUMERIC(19,2) NOT NULL CHECK(commissions>=0),
 gateway_fees NUMERIC(19,2) NOT NULL CHECK(gateway_fees>=0), overhead NUMERIC(19,2) NOT NULL CHECK(overhead>=0),
 other_net_expense NUMERIC(19,2) NOT NULL, profit NUMERIC(19,2) NOT NULL,
 evidence VARCHAR(500) NOT NULL CHECK(length(trim(evidence))>0), reviewed_by BIGINT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK(profit=net_sales-cost_of_sales-wastage-commissions-gateway_fees-overhead-other_net_expense)
);
CREATE INDEX idx_location_financial_review ON location_financial_review(location_id,operator_id,period_from,period_to,id DESC);
CREATE TABLE location_staff_payroll_review (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES location_admin_staff(user_id),
 location_id BIGINT NOT NULL REFERENCES locations(id), operator_id BIGINT REFERENCES food_court_operator(id),
 pay_month DATE NOT NULL CHECK(extract(day from pay_month)=1),
 base_pay NUMERIC(19,2) NOT NULL CHECK(base_pay>=0), overtime_minutes INTEGER NOT NULL CHECK(overtime_minutes>=0),
 overtime_hourly_rate NUMERIC(19,2) NOT NULL CHECK(overtime_hourly_rate>=0), overtime_pay NUMERIC(19,2) NOT NULL CHECK(overtime_pay>=0),
 allowances NUMERIC(19,2) NOT NULL CHECK(allowances>=0), employee_pf NUMERIC(19,2) NOT NULL CHECK(employee_pf>=0),
 employee_esi NUMERIC(19,2) NOT NULL CHECK(employee_esi>=0), tds NUMERIC(19,2) NOT NULL CHECK(tds>=0),
 professional_tax NUMERIC(19,2) NOT NULL CHECK(professional_tax>=0), other_deductions NUMERIC(19,2) NOT NULL CHECK(other_deductions>=0),
 gross NUMERIC(19,2) NOT NULL, net NUMERIC(19,2) NOT NULL CHECK(net>=0),
 evidence VARCHAR(500) NOT NULL CHECK(length(trim(evidence))>0), reviewed_by BIGINT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK(gross=base_pay+overtime_pay+allowances),
 CHECK(net=gross-employee_pf-employee_esi-tds-professional_tax-other_deductions)
);
CREATE INDEX idx_location_staff_payroll_review ON location_staff_payroll_review(location_id,operator_id,pay_month,user_id,id DESC);
