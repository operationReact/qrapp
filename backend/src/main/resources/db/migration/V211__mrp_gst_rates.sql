-- GST rates printed on suppliers' bills for packed products. Food keeps GST_5_INTRA.
INSERT INTO tax_profile (code, name, tax_type, gst_rate, cgst_rate, sgst_rate, igst_rate, active, effective_from, itc_eligible) VALUES
 ('GST_0', 'GST 0% (exempt)', 'NONE', 0, 0, 0, 0, TRUE, CURRENT_DATE, FALSE),
 ('GST_18_INTRA', 'GST 18% (9% CGST + 9% SGST)', 'INTRA_STATE', 18, 9, 9, 0, TRUE, CURRENT_DATE, TRUE),
 ('GST_40_INTRA', 'GST 40% (20% CGST + 20% SGST)', 'INTRA_STATE', 40, 20, 20, 0, TRUE, CURRENT_DATE, TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO app_settings (key, value, description) VALUES
 ('mrp_tcs_percent', '0.5', 'TCS on packed products sold by an operator through the app, % of the price before GST.')
ON CONFLICT (key) DO NOTHING;

-- GST numbers that operators gave when they joined.
UPDATE food_court_operator f SET gstin = coalesce(f.gstin, upper(a.gstin)), business_address = coalesce(f.business_address, a.business_address)
FROM operator_onboarding a WHERE a.operator_id = f.id AND a.status = 'ACTIVE';
