package com.broandbro.qrapp.accounting;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Normal-rate planning estimate, not an income-tax return. No automatic expense deductions. */
public final class LlpTaxEstimate {
    private static final BigDecimal ZERO=BigDecimal.ZERO, LIMIT=new BigDecimal("10000000"),
        MAX=new BigDecimal("999999999999.99"), RATE=new BigDecimal("0.30"),
        SURCHARGE=new BigDecimal("0.12"), CESS=new BigDecimal("0.04");
    private LlpTaxEstimate() {}
    public record Input(int taxYear, BigDecimal bookProfit, BigDecimal addBack, BigDecimal deduction, BigDecimal advancePaid) {}
    public record Result(BigDecimal taxableProfit, BigDecimal baseTax, BigDecimal surcharge,
        BigDecimal marginalRelief, BigDecimal cess, BigDecimal estimatedTax, BigDecimal balance,
        BigDecimal excessAdvance, BigDecimal afterTaxBookProfit) {}
    public static Result calculate(Input i) {
        if(i==null || (i.taxYear()!=2025 && i.taxYear()!=2026)) throw new IllegalArgumentException("unsupported_tax_year");
        check(i.bookProfit(), true); check(i.addBack(), false); check(i.deduction(), false); check(i.advancePaid(), false);
        BigDecimal taxable=i.bookProfit().add(i.addBack()).subtract(i.deduction()).max(ZERO);
        BigDecimal base=taxable.multiply(RATE);
        BigDecimal surcharge=taxable.compareTo(LIMIT)>0?base.multiply(SURCHARGE):ZERO;
        BigDecimal relief=taxable.compareTo(LIMIT)>0?base.add(surcharge)
            .subtract(LIMIT.multiply(RATE).add(taxable.subtract(LIMIT))).max(ZERO):ZERO;
        BigDecimal liabilityBeforeCess=base.add(surcharge).subtract(relief);
        BigDecimal cess=money(liabilityBeforeCess.multiply(CESS)), total=money(liabilityBeforeCess.add(cess));
        return new Result(money(taxable),money(base),money(surcharge),money(relief),cess,total,
            money(total.subtract(i.advancePaid()).max(ZERO)),money(i.advancePaid().subtract(total).max(ZERO)),
            money(i.bookProfit().subtract(total)));
    }
    private static void check(BigDecimal value, boolean signed) {
        if(value==null || (!signed && value.signum()<0) || value.scale()>2 || value.abs().compareTo(MAX)>0)
            throw new IllegalArgumentException("invalid_tax_amount");
    }
    private static BigDecimal money(BigDecimal value){return value.setScale(2,RoundingMode.HALF_UP);}
}
