package com.broandbro.qrapp.promotion.engine.rule.impl;

import com.broandbro.qrapp.promotion.engine.EligibilityContext;
import com.broandbro.qrapp.promotion.engine.rule.PromotionRule;
import com.broandbro.qrapp.promotion.engine.rule.RuleParams;
import com.broandbro.qrapp.promotion.engine.rule.RuleResult;
import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.enums.RuleType;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Component;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.Locale;
import java.util.TreeSet;
import java.util.stream.Collectors;

/** Certain days or hours of the week, by when the order is placed. The end time itself is not included. */
@Component
public class TimeWindowRule implements PromotionRule {
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH);

    @Override
    public boolean supports(RuleType ruleType) { return ruleType == RuleType.TIME_WINDOW; }

    @Override
    public RuleResult evaluate(EligibilityContext ctx, Promotion promotion, String paramsJson) {
        JsonNode params = RuleParams.read(paramsJson);
        TreeSet<Integer> days = new TreeSet<>();
        params.path("days").forEach(d -> days.add(d.asInt()));
        LocalTime from, to;
        try {
            from = params.hasNonNull("from") ? LocalTime.parse(params.get("from").asText()) : null;
            to = params.hasNonNull("to") ? LocalTime.parse(params.get("to").asText()) : null;
        } catch (RuntimeException e) {
            return RuleResult.fail("This offer isn't available");
        }
        LocalDateTime now = ctx.evaluatedAt();
        boolean today = days.isEmpty() || days.contains(now.getDayOfWeek().getValue());
        boolean inHours = (from == null || !now.toLocalTime().isBefore(from)) && (to == null || now.toLocalTime().isBefore(to));
        return today && inHours ? RuleResult.pass() : RuleResult.fail("This offer runs " + describe(days, from, to));
    }

    private static String describe(TreeSet<Integer> days, LocalTime from, LocalTime to) {
        String when = days.isEmpty() || days.size() == 7 ? "every day" : "on " + days.stream().filter(d -> d >= 1 && d <= 7)
                .map(d -> DayOfWeek.of(d).getDisplayName(TextStyle.SHORT, Locale.ENGLISH)).collect(Collectors.joining(", "));
        if (from != null && to != null) return when + ", " + CLOCK.format(from) + " to " + CLOCK.format(to);
        if (from != null) return when + " from " + CLOCK.format(from);
        return to != null ? when + " until " + CLOCK.format(to) : when;
    }
}
