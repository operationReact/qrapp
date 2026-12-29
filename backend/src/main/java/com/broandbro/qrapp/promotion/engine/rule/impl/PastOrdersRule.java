package com.broandbro.qrapp.promotion.engine.rule.impl;

import com.broandbro.qrapp.promotion.engine.EligibilityContext;
import com.broandbro.qrapp.promotion.engine.rule.PromotionRule;
import com.broandbro.qrapp.promotion.engine.rule.RuleParams;
import com.broandbro.qrapp.promotion.engine.rule.RuleResult;
import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.enums.RuleType;
import org.springframework.stereotype.Component;

@Component
public class PastOrdersRule implements PromotionRule {

    @Override
    public boolean supports(RuleType ruleType) { return ruleType == RuleType.PAST_ORDERS; }

    @Override
    public RuleResult evaluate(EligibilityContext ctx, Promotion promotion, String paramsJson) {
        int needed = RuleParams.read(paramsJson).path("orders").asInt(0);
        if (needed < 1) return RuleResult.fail("This offer isn't available");
        int left = needed - ctx.user().orderCount();
        return left <= 0 ? RuleResult.pass() : RuleResult.fail(left == 1 ? "Unlocks after 1 more order" : "Unlocks after " + left + " more orders");
    }
}
