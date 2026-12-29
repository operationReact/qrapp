-- Milestone codes were open to anyone who had them. Each now names the customer who earned it.
-- No minSpend here: codes already handed out keep working for their owner as before.
INSERT INTO promotion_rule (promotion_id, rule_type, params, created_at)
SELECT p.id, 'CUSTOMER', json_build_object('userId', m.user_id)::text, NOW()
FROM user_milestone m
JOIN promotion p ON p.code = m.coupon_code
WHERE NOT EXISTS (SELECT 1 FROM promotion_rule r WHERE r.promotion_id = p.id AND r.rule_type = 'CUSTOMER');
