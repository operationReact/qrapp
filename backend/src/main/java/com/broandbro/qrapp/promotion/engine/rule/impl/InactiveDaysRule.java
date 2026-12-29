package com.broandbro.qrapp.promotion.engine.rule.impl;

import com.broandbro.qrapp.promotion.engine.EligibilityContext;
import com.broandbro.qrapp.promotion.engine.rule.PromotionRule;
import com.broandbro.qrapp.promotion.engine.rule.RuleParams;
import com.broandbro.qrapp.promotion.engine.rule.RuleResult;
import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.enums.RuleType;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

@Component
public class InactiveDaysRule implements PromotionRule {

    @Override
    public boolean supports(RuleType ruleType) { return ruleType == RuleType.INACTIVE_DAYS; }

    @Override
    public RuleResult evaluate(EligibilityContext ctx, Promotion promotion, String paramsJson) {
        int days = RuleParams.read(paramsJson).path("days").asInt(0);
        LocalDateTime last = ctx.user().lastOrderAt();
        return days > 0 && last != null && !last.isAfter(ctx.evaluatedAt().minusDays(days))
                ? RuleResult.pass()
                : RuleResult.fail("This offer is for customers who haven't ordered in a while");
    }
}
