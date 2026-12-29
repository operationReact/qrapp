package com.broandbro.qrapp.promotion.service;

import com.broandbro.qrapp.promotion.dto.CreatePromotionRequest;
import com.broandbro.qrapp.promotion.engine.CartContext;
import com.broandbro.qrapp.promotion.engine.EligibilityContext;
import com.broandbro.qrapp.promotion.engine.EligibilityResult;
import com.broandbro.qrapp.promotion.engine.UserContext;
import com.broandbro.qrapp.promotion.engine.reward.RewardEngine;
import com.broandbro.qrapp.promotion.engine.rule.PromotionRuleEngine;
import com.broandbro.qrapp.promotion.engine.rule.RuleParams;
import com.broandbro.qrapp.promotion.engine.rule.impl.CustomerRule;
import com.broandbro.qrapp.promotion.engine.rule.impl.InactiveDaysRule;
import com.broandbro.qrapp.promotion.engine.rule.impl.PastOrdersRule;
import com.broandbro.qrapp.promotion.engine.rule.impl.TimeWindowRule;
import com.broandbro.qrapp.promotion.engine.scope.PromotionScopeFilter;
import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.entity.PromotionReward;
import com.broandbro.qrapp.promotion.entity.PromotionRuleEntity;
import com.broandbro.qrapp.promotion.entity.PromotionScope;
import com.broandbro.qrapp.promotion.enums.RewardType;
import com.broandbro.qrapp.promotion.enums.RuleType;
import com.broandbro.qrapp.promotion.enums.ScopeType;
import com.broandbro.qrapp.promotion.repository.PromotionRepository;
import com.broandbro.qrapp.promotion.repository.PromotionUsageRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Who an offer is for, decided by what they have ordered. */
class AdminPromotionRulesTest {
    /** A Wednesday. */
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 30, 15, 30);

    private final PromotionUsageRepository usage = mock(PromotionUsageRepository.class);
    private final RewardEngine rewards = mock(RewardEngine.class);
    private final PromotionRuleEngine engine = new PromotionRuleEngine(
            List.of(new CustomerRule(), new InactiveDaysRule(), new PastOrdersRule(), new TimeWindowRule()), new PromotionScopeFilter(), rewards, usage);

    private static Promotion offer(RuleType type, String params) {
        Promotion p = Promotion.builder().id(1L).title("Offer").isActive(true).build();
        p.setReward(PromotionReward.builder().promotion(p).rewardType(RewardType.FLAT_DISCOUNT).value(BigDecimal.TEN).build());
        if (type != null) p.getRules().add(PromotionRuleEntity.builder().promotion(p).ruleType(type).params(params).build());
        return p;
    }

    private EligibilityResult check(Promotion p, int orders, LocalDateTime last, String spend) { return check(p, orders, last, spend, 1L); }

    private EligibilityResult check(Promotion p, int orders, LocalDateTime last, String spend, Long location) {
        when(rewards.compute(any(), any())).thenReturn(BigDecimal.TEN);
        return engine.evaluate(new EligibilityContext(new UserContext(5L, orders, last, new BigDecimal(spend)),
                new CartContext(location, new BigDecimal("200"), BigDecimal.ZERO, List.of()), NOW), p);
    }

    @Test
    void aRewardOpensForItsOwnerOnceTheirOrdersAreCompleted() {
        assertThat(check(offer(RuleType.CUSTOMER, "{\"userId\":5,\"minSpend\":500}"), 1, NOW, "500").eligible()).isTrue();
        assertThat(check(offer(RuleType.CUSTOMER, "{\"userId\":5,\"minSpend\":500}"), 1, NOW, "499.99").failureReason()).contains("completed");
        assertThat(check(offer(RuleType.CUSTOMER, "{\"userId\" : 5}"), 1, NOW, "0").eligible()).isTrue();
        assertThat(check(offer(RuleType.CUSTOMER, "{\"userId\":6}"), 9, NOW, "9000").eligible()).isFalse();
        assertThat(check(offer(RuleType.CUSTOMER, "broken"), 9, NOW, "9000").eligible()).isFalse();
        assertThat(RuleParams.belongsToSomeoneElse(offer(RuleType.CUSTOMER, "{\"userId\":6}"), 5L)).isTrue();
        assertThat(RuleParams.belongsToSomeoneElse(offer(RuleType.CUSTOMER, "{\"userId\":5}"), 5L)).isFalse();
        assertThat(RuleParams.belongsToSomeoneElse(offer(null, null), 5L)).isFalse();
    }

    @Test
    void comingBackMeansHavingOrderedBefore() {
        Promotion p = offer(RuleType.INACTIVE_DAYS, "{\"days\":30}");
        assertThat(check(p, 3, NOW.minusDays(30), "0").eligible()).isTrue();
        assertThat(check(p, 3, NOW.minusDays(29), "0").eligible()).isFalse();
        assertThat(check(p, 0, null, "0").eligible()).isFalse();
    }

    @Test
    void regularsAreCountedByOrders() {
        Promotion p = offer(RuleType.PAST_ORDERS, "{\"orders\":5}");
        assertThat(check(p, 5, NOW, "0").eligible()).isTrue();
        assertThat(check(p, 4, NOW, "0").failureReason()).isEqualTo("Unlocks after 1 more order");
        assertThat(check(p, 2, NOW, "0").failureReason()).isEqualTo("Unlocks after 3 more orders");
    }

    @Test
    void quietHoursEndWhenTheySay() {
        assertThat(check(offer(RuleType.TIME_WINDOW, "{\"days\":[3],\"from\":\"15:30\",\"to\":\"18:00\"}"), 0, null, "0").eligible()).isTrue();
        assertThat(check(offer(RuleType.TIME_WINDOW, "{\"days\":[],\"from\":\"12:00\",\"to\":\"15:30\"}"), 0, null, "0").eligible()).isFalse();
        assertThat(check(offer(RuleType.TIME_WINDOW, "{\"days\":[1,2],\"from\":\"15:00\",\"to\":\"18:00\"}"), 0, null, "0").failureReason())
                .startsWith("This offer runs on Mon, Tue, 3:00");
        assertThat(check(offer(RuleType.TIME_WINDOW, "{\"days\":[3]}"), 0, null, "0").eligible()).isTrue();
    }

    @Test
    void limitsHoldWithoutARuleRow() {
        Promotion p = offer(null, null);
        p.setTotalUsageLimit(10);
        p.setPerUserLimit(1);
        assertThat(check(p, 0, null, "0").eligible()).isTrue();
        when(usage.countByPromotionIdAndUserId(1L, 5L)).thenReturn(1L);
        assertThat(check(p, 0, null, "0").failureReason()).contains("already used");
        when(usage.countByPromotionId(1L)).thenReturn(10L);
        assertThat(check(p, 0, null, "0").failureReason()).contains("usage limit");
    }

    @Test
    void anOfferForOneFoodCourtStaysThere() {
        Promotion p = offer(null, null);
        p.getScopes().add(PromotionScope.builder().promotion(p).scopeType(ScopeType.RESTAURANT).scopeId(7L).build());
        assertThat(check(p, 0, null, "0", 7L).eligible()).isTrue();
        assertThat(check(p, 0, null, "0", 8L).eligible()).isFalse();
        assertThat(check(p, 0, null, "0", null).eligible()).isFalse();
    }

    @Test
    void rulesThatCannotWorkAreRefusedAndUsedPromotionsAreKept() {
        PromotionRepository promotions = mock(PromotionRepository.class);
        var service = new AdminPromotionService(promotions, usage, rewards);
        assertThatThrownBy(() -> service.createPromotion(request("INACTIVE_DAYS", "{}"), "a")).hasMessageContaining("how many days");
        assertThatThrownBy(() -> service.createPromotion(request("PAST_ORDERS", "{\"orders\":0}"), "a")).hasMessageContaining("how many orders");
        assertThatThrownBy(() -> service.createPromotion(request("TIME_WINDOW", "{\"from\":\"18:00\",\"to\":\"15:00\"}"), "a")).hasMessageContaining("after they start");
        when(promotions.existsById(1L)).thenReturn(true);
        when(usage.existsByPromotionId(1L)).thenReturn(true);
        assertThatThrownBy(() -> service.deletePromotion(1L)).isInstanceOf(IllegalStateException.class).hasMessageContaining("Switch it off");
    }

    private static CreatePromotionRequest request(String type, String params) {
        var r = new CreatePromotionRequest();
        r.setCode("A"); r.setTitle("A"); r.setPromoType("COUPON_CODE");
        var rule = new CreatePromotionRequest.RuleRequest(); rule.setRuleType(type); rule.setParams(params);
        r.setRules(List.of(rule));
        var reward = new CreatePromotionRequest.RewardRequest(); reward.setRewardType("FLAT_DISCOUNT"); reward.setValue(BigDecimal.TEN);
        r.setReward(reward);
        return r;
    }
}
