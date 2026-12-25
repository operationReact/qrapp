-- Profit wanted on each dish, as a percentage of its food cost. The editor uses it to work out a price.
-- NULL means the price is set by hand. Changing it never changes a live price by itself.
ALTER TABLE menu_item ADD COLUMN target_profit_percent NUMERIC(6,2)
    CONSTRAINT ck_menu_item_target_profit CHECK (target_profit_percent >= 0 AND target_profit_percent <= 1000);

-- Charges that are the same at every location. Platform fee and revenue share stay on each location's agreement.
INSERT INTO app_settings (key, value, description) VALUES
    ('pricing_gateway_fee_percent', '1.99', 'Payment gateway fee, % of the amount a customer pays online.'),
    ('pricing_gateway_tax_percent', '18', 'GST on the payment gateway fee, % of that fee.'),
    ('pricing_commission_tax_percent', '0', 'GST on the platform fee and revenue share, % of those charges. 0 = not charged.')
ON CONFLICT (key) DO NOTHING;
