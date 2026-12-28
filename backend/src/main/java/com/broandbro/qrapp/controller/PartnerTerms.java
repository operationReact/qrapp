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
        return offerOf(locations, rate, commission, wording(body, rate));
    }

    /** With this exact wording, such as one already agreed with the partner. */
    static String offerOf(List<String> locations, BigDecimal rate, String commission, String wording) {
        return "Locations: " + String.join(", ", locations) + (rate == null ? "" : "\n" + commission) + "\n\nTERMS AND CONDITIONS\n\n" + wording;
    }

    /** One part of the agreement as people see it. A part without a heading is a plain paragraph. */
    record Part(String heading, String text) {
        /** Something to call it by. */
        String name() { return heading != null ? heading : text.length() <= 60 ? text.replace('\n', ' ') : text.substring(0, 57).replace('\n', ' ').strip() + "…"; }
    }

    static List<Part> parts(String wording) {
        var parts = new ArrayList<Part>();
        for (String block : wording.replace("\r\n", "\n").strip().split("\n{2,}")) {
            int end = block.indexOf('\n');
            parts.add(end > 0 && end < 80 ? new Part(block.substring(0, end), block.substring(end + 1)) : new Part(null, block));
        }
        return parts;
    }

    static String join(List<Part> parts) {
        return String.join("\n\n", parts.stream().map(part -> part.heading() == null ? part.text() : part.heading() + "\n" + part.text()).toList());
    }

    /** The number a new point at the end gets, or 0 when the agreement isn't numbered. */
    static int nextNumber(List<Part> parts) {
        int last = 0;
        for (var part : parts) {
            var number = Pattern.compile("^(\\d{1,2})\\.\\s").matcher(part.heading() == null ? part.text() : part.heading());
            if (number.find()) last = Math.max(last, Integer.parseInt(number.group(1)));
        }
        return last == 0 ? 0 : last + 1;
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
