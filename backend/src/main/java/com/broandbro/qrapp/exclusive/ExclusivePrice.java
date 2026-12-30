package com.broandbro.qrapp.exclusive;

import com.broandbro.qrapp.service.ItemPrice;
import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Who gets what from one exclusive product. {@code frontend/src/lib/exclusiveMenu.js} does the same sum.
 *
 * @param gst      in the price
 * @param gateway  the online payment charge, with its GST
 * @param operator their share of the profit before the payment charge, as operator_product_share works it out; null when nobody decided it
 * @param ours     what is left for Bro &amp; Bro
 */
public record ExclusivePrice(BigDecimal price, BigDecimal gst, BigDecimal gateway, BigDecimal profit, BigDecimal operator, BigDecimal ours) {
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    /** The price that covers GST, the payment charge, the cost and the profit wanted, ending in 0, 5 or 9 and never above the printed price. */
    static BigDecimal suggest(BigDecimal cost, BigDecimal profitPercent, BigDecimal gstRate, BigDecimal printed, double gatewayFee, double gatewayTax) {
        BigDecimal price = ItemPrice.selling(cost, profitPercent, gstRate, new ItemPrice.Terms(false, 0, 0, gatewayFee, gatewayTax, 0));
        return price != null && printed != null && price.compareTo(printed) > 0 ? printed : price;
    }

    static ExclusivePrice of(BigDecimal price, BigDecimal cost, BigDecimal gstRate, BigDecimal sharePercent, double gatewayFee, double gatewayTax) {
        BigDecimal net = price.divide(BigDecimal.ONE.add(gstRate.divide(HUNDRED)), 2, RoundingMode.HALF_UP), profit = net.subtract(cost);
        BigDecimal fee = part(price, BigDecimal.valueOf(gatewayFee)), gateway = fee.add(part(fee, BigDecimal.valueOf(gatewayTax)));
        BigDecimal operator = sharePercent == null ? null : part(profit.max(BigDecimal.ZERO), sharePercent);
        return new ExclusivePrice(price, price.subtract(net), gateway, profit, operator, profit.subtract(gateway).subtract(operator == null ? BigDecimal.ZERO : operator));
    }
    private static BigDecimal part(BigDecimal value, BigDecimal percent) { return value.multiply(percent).divide(HUNDRED, 2, RoundingMode.HALF_UP); }
}
