package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** The wording of one partner's agreement. A partner who earns nothing never reads about commission, statements or payment. */
final class PartnerTerms {
    /** How offers started before the wording was cleaned up. Unsigned ones are written again. */
    static final String OLD_HEADING = "TERMS AND CONDITIONS (version ";
    private static final Pattern CLAUSE = Pattern.compile("(?m)^(\\d{1,2})\\.[ \\t]+(\\S.*)$");
    private static final Pattern MONEY_HEADING = Pattern.compile("(?i)\\b(commissions?|statements?|payments?|payouts?|tax|taxes|earnings|invoices?|invoicing)\\b");
    private static final Pattern MONEY = Pattern.compile("(?i)\\bcommissions?\\b|\\bmonthly statements?\\b");
    /** Sentences that also say something else, so only the money part goes. */
    private static final String[][] KEEP = {
        {"prepare your sales and commission statements", "share sales reports with you"},
        {"including commission and sales figures", "including sales figures"},
        {"A change to your commission or to either side's responsibilities applies", "A change to either side's responsibilities applies"},
        {"We pay the commission earned up to the last day, and you let us", "You let us"},
    };

    private PartnerTerms() {}

    static String offer(List<String> locations, BigDecimal rate, String commission, String body) {
        return "Locations: " + String.join(", ", locations) + (rate == null ? "" : "\n" + commission)
                + "\n\nTERMS AND CONDITIONS\n\n" + wording(body, rate);
    }

    static String wording(String body, BigDecimal rate) { return rate == null ? withoutMoney(body) : body; }

    static String withoutMoney(String body) {
        String text = body.replace("\r\n", "\n");
        for (String[] pair : KEEP) text = text.replace(pair[0], pair[1]);
        var starts = CLAUSE.matcher(text).results().toList();
        var parts = new ArrayList<String>();
        if (starts.isEmpty()) return withoutMoneySentences(text).strip();
        String before = withoutMoneySentences(text.substring(0, starts.get(0).start())).strip();
        if (!before.isEmpty()) parts.add(before);
        int number = 0;
        for (int i = 0; i < starts.size(); i++) {
            var start = starts.get(i);
            String heading = start.group(2).strip();
            // "Customer payments" is about our customers, not about paying the partner.
            if (MONEY_HEADING.matcher(heading).find() && !heading.toLowerCase(java.util.Locale.ROOT).contains("customer")) continue;
            String rest = text.substring(start.end(), i + 1 < starts.size() ? starts.get(i + 1).start() : text.length());
            String kept = withoutMoneySentences(rest).strip();
            if (kept.isEmpty() && !rest.isBlank()) continue;
            parts.add(++number + ". " + heading + (kept.isEmpty() ? "" : "\n" + kept));
        }
        return String.join("\n\n", parts);
    }

    private static String withoutMoneySentences(String text) {
        var lines = new ArrayList<String>();
        for (String line : text.split("\n", -1)) {
            if (!MONEY.matcher(line).find()) { lines.add(line); continue; }
            var kept = new ArrayList<String>();
            for (String sentence : line.split("(?<=[.!?;])\\s+")) if (!MONEY.matcher(sentence).find()) kept.add(sentence);
            if (!kept.isEmpty()) lines.add(String.join(" ", kept));
        }
        return String.join("\n", lines).replaceAll("\n{3,}", "\n\n");
    }
}
