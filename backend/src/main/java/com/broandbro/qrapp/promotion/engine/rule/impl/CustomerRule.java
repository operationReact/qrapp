package com.broandbro.qrapp.promotion.engine.rule.impl;

import com.broandbro.qrapp.promotion.engine.EligibilityContext;
import com.broandbro.qrapp.promotion.engine.rule.PromotionRule;
import com.broandbro.qrapp.promotion.engine.rule.RuleParams;
import com.broandbro.qrapp.promotion.engine.rule.RuleResult;
import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.enums.RuleType;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Component;

/** A code earned by one customer. It opens once the orders that earned it are completed, so a cancelled order earns nothing. */
@Component
public class CustomerRule implements PromotionRule {

    @Override
    public boolean supports(RuleType ruleType) { return ruleType == RuleType.CUSTOMER; }

    @Override
    public RuleResult evaluate(EligibilityContext ctx, Promotion promotion, String paramsJson) {
        JsonNode params = RuleParams.read(paramsJson);
        if (ctx.user().id() == null || params.path("userId").asLong(0) != ctx.user().id()) {
            return RuleResult.fail("This code belongs to another customer");
        }
        if (params.hasNonNull("minSpend") && ctx.user().completedSpend().compareTo(params.get("minSpend").decimalValue()) < 0) {
            return RuleResult.fail("This reward opens when your order is completed");
        }
        return RuleResult.pass();
    }
}
