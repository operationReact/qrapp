package com.broandbro.qrapp.promotion.service;

import com.broandbro.qrapp.promotion.dto.CreatePromotionRequest;
import com.broandbro.qrapp.promotion.dto.PromotionResponse;
import com.broandbro.qrapp.promotion.engine.reward.RewardEngine;
import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.entity.PromotionRuleEntity;
import com.broandbro.qrapp.promotion.enums.RuleType;
import com.broandbro.qrapp.promotion.repository.PromotionRepository;
import com.broandbro.qrapp.promotion.repository.PromotionUsageRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AdminPromotionEditTest {
    private final PromotionRepository promotions = mock(PromotionRepository.class);
    private final AdminPromotionService service = new AdminPromotionService(promotions, mock(PromotionUsageRepository.class), mock(RewardEngine.class));

    @BeforeEach
    void save() { when(promotions.save(any())).thenAnswer(call -> call.getArgument(0)); }

    private static CreatePromotionRequest request(String code) {
        var r = new CreatePromotionRequest();
        r.setCode(code); r.setTitle("Save"); r.setPromoType("COUPON_CODE");
        var rule = new CreatePromotionRequest.RuleRequest(); rule.setRuleType("MIN_ORDER_AMOUNT"); rule.setParams("{\"minAmount\":499}");
        r.setRules(List.of(rule));
        var reward = new CreatePromotionRequest.RewardRequest(); reward.setRewardType("FLAT_DISCOUNT"); reward.setValue(new BigDecimal("120"));
        r.setReward(reward);
        return r;
    }

    @Test
    void theMinimumOrderIsReturnedSoAnEditCanKeepIt() {
        var promotion = Promotion.builder().id(1L).title("Save").build();
        promotion.getRules().add(PromotionRuleEntity.builder().promotion(promotion).ruleType(RuleType.MIN_ORDER_AMOUNT).params("{\"minAmount\":499}").build());
        when(promotions.findById(1L)).thenReturn(Optional.of(promotion));
        assertThat(service.getPromotion(1L).getRules()).extracting(PromotionResponse.RuleInfo::getParams).containsExactly("{\"minAmount\":499}");
        assertThat(service.updatePromotion(1L, request("SAVE"), "a").getRules()).hasSize(1);
    }

    @Test
    void aCodeBelongsToOnePromotion() {
        when(promotions.findByCode("SAVE")).thenReturn(Optional.of(Promotion.builder().id(1L).build()));
        assertThatThrownBy(() -> service.createPromotion(request("save"), "a")).hasMessageContaining("already used");
        when(promotions.findById(1L)).thenReturn(Optional.of(Promotion.builder().id(1L).title("Save").build()));
        assertThat(service.updatePromotion(1L, request("save"), "a").getCode()).isEqualTo("SAVE");
    }

    @Test
    void impossibleOffersAreRefused() {
        var r = request("A");
        r.setStartsAt(LocalDateTime.of(2026, 12, 25, 10, 0)); r.setExpiresAt(LocalDateTime.of(2026, 12, 25, 9, 0));
        assertThatThrownBy(() -> service.createPromotion(r, "a")).hasMessageContaining("after the start");
        var percent = request("B"); percent.getReward().setRewardType("PERCENTAGE_DISCOUNT");
        assertThatThrownBy(() -> service.createPromotion(percent, "a")).hasMessageContaining("100");
        var zero = request("C"); zero.getReward().setValue(BigDecimal.ZERO);
        assertThatThrownBy(() -> service.createPromotion(zero, "a")).hasMessageContaining("above zero");
        var blank = request(" ");
        assertThatThrownBy(() -> service.createPromotion(blank, "a")).hasMessageContaining("coupon code");
    }
}
