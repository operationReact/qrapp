package com.broandbro.qrapp.promotion.engine.rule;

import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.enums.RuleType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Reads the JSON a promotion rule is stored with. */
public final class RuleParams {
    private static final ObjectMapper JSON = new ObjectMapper();

    private RuleParams() {}

    /** An empty object when the text can't be read, so a rule that needs a value refuses instead of letting everyone through. */
    public static JsonNode read(String params) {
        try {
            JsonNode node = params == null ? null : JSON.readTree(params);
            return node != null && node.isObject() ? node : JSON.createObjectNode();
        } catch (Exception e) {
            return JSON.createObjectNode();
        }
    }

    public static boolean has(Promotion promotion, RuleType type) {
        return promotion.getRules() != null && promotion.getRules().stream().anyMatch(r -> r.getRuleType() == type);
    }

    /** The customer a personal code belongs to; null when it is for everyone. 0 when it is personal but unreadable. */
    public static Long ownerOf(Promotion promotion) {
        if (promotion.getRules() == null) return null;
        return promotion.getRules().stream().filter(r -> r.getRuleType() == RuleType.CUSTOMER)
                .map(r -> read(r.getParams()).path("userId").asLong(0)).findFirst().orElse(null);
    }

    public static boolean belongsToSomeoneElse(Promotion promotion, Long userId) {
        Long owner = ownerOf(promotion);
        return owner != null && !owner.equals(userId);
    }
}
