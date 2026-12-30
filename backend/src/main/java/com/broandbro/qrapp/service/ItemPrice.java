package com.broandbro.qrapp.service;

import java.math.BigDecimal;
import java.util.Map;

/**
 * Works out a dish's selling price from what it costs to make and the profit wanted on that cost.
 *
 * <p>The menu editor does the same sum in {@code frontend/src/lib/itemPricing.js}. Both use the same steps in the
 * same order, on doubles, so that a price set here opens in the editor as the very same price.
 */
public final class ItemPrice {
    private ItemPrice() {}

    /** What is taken out of a price at one location. A location with no operator has no platform fee or revenue share. */
    public record Terms(boolean operator, double platformFee, double revenueShare, double gatewayFee, double gatewayTax, double commissionTax) {
        /** From the terms that the pricing screen reads. */
        public static Terms from(Map<String, Object> terms) {
            return new Terms("OPERATOR_MANAGED".equals(terms.get("operatingModel")), number(terms, "platformFee"), number(terms, "revenueShare"),
                    number(terms, "gatewayFee"), number(terms, "gatewayTax"), number(terms, "commissionTax"));
        }
        /** The same location with our share of one dish: the platform fee stays, and the revenue share is the rest. Null is the usual share. */
        public Terms withShare(BigDecimal share) {
            if (!operator || share == null) return this;
            double all = share.doubleValue(), fee = Math.min(platformFee, all);
            return new Terms(true, fee, all - fee, gatewayFee, gatewayTax, commissionTax);
        }
        private static double number(Map<String, Object> terms, String key) {
            return terms.get(key) == null ? 0 : ((Number) terms.get(key)).doubleValue();
        }
    }

    /** The selling price, ending in 0, 5 or 9, or null if the charges leave nothing to pay the cost from. */
    public static BigDecimal selling(BigDecimal cost, BigDecimal profitPercent, BigDecimal gstRate, Terms terms) {
        Long exact = lowest(cost.doubleValue(), profitPercent.doubleValue(), gstRate.doubleValue(), terms);
        return exact == null ? null : BigDecimal.valueOf(neat(exact, lowest(cost.doubleValue(), 0, gstRate.doubleValue(), terms)));
    }

    /** The lowest whole-rupee price that leaves the cost and the profit after every charge. */
    static Long lowest(double cost, double percent, double gst, Terms t) {
        if (!(cost > 0) || !(percent >= 0)) return null;
        double fees = t.operator() ? (t.platformFee() + t.revenueShare()) / 100 * (1 + t.commissionTax() / 100) : 0;
        double kept = (1 - fees) / (1 + gst / 100) - t.gatewayFee() / 100 * (1 + t.gatewayTax() / 100);
        if (kept <= 0.01) return null;
        double wanted = paise(cost * (1 + percent / 100));
        long price = Math.max(1, (long) Math.ceil(wanted / kept - 0.02));
        while (left(price, gst, t) < wanted) price++;
        return price;
    }

    /** The nearest price ending in 0, 5 or 9, the higher one if two are as near. Never below {@code floor}. */
    static long neat(long price, long floor) {
        for (long away = 0; ; away++) {
            if (isNeat(price + away)) return price + away;
            if (price - away >= Math.max(1, floor) && isNeat(price - away)) return price - away;
        }
    }

    /** What stays with whoever runs the counter, before the cost of the dish. */
    static double left(double paid, double gst, Terms t) {
        double beforeGst = paise(paid / (1 + gst / 100));
        double fees = paise((t.operator() ? share(beforeGst, t.platformFee()) : 0) + (t.operator() ? share(beforeGst, t.revenueShare()) : 0));
        double feesTax = share(fees, t.commissionTax()), gatewayFee = share(paid, t.gatewayFee());
        double gateway = paise(gatewayFee + share(gatewayFee, t.gatewayTax()));
        return paise(beforeGst - fees - feesTax - gateway);
    }

    private static boolean isNeat(long price) { return price % 10 == 0 || price % 10 == 5 || price % 10 == 9; }
    private static double share(double value, double percent) { return paise(value * percent / 100); }
    /** Math.floor(x + 0.5) is how JavaScript rounds, for losses too. */
    private static double paise(double value) { return Math.floor((value + Math.ulp(1.0)) * 100 + 0.5) / 100; }
}
