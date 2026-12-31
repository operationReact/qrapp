package com.broandbro.qrapp.accounting;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import static org.junit.jupiter.api.Assertions.*;
class LlpTaxEstimateTest {
 private static BigDecimal n(String n){return new BigDecimal(n);}
 @Test void ordinaryRateAndAdvanceTax(){
  var r=LlpTaxEstimate.calculate(new LlpTaxEstimate.Input(2026,n("620000"),n("0"),n("0"),n("60000")));
  assertEquals(n("193440.00"),r.estimatedTax());assertEquals(n("133440.00"),r.balance());assertEquals(n("426560.00"),r.afterTaxBookProfit());
 }
 @Test void negativeProfitAndExcessAdvance(){
  var r=LlpTaxEstimate.calculate(new LlpTaxEstimate.Input(2026,n("-20000"),n("10000"),n("0"),n("1000")));
  assertEquals(n("0.00"),r.estimatedTax());assertEquals(n("1000.00"),r.excessAdvance());assertEquals(n("-20000.00"),r.afterTaxBookProfit());
 }
 @Test void surchargeMarginalRelief(){
  var r=LlpTaxEstimate.calculate(new LlpTaxEstimate.Input(2026,n("10000001"),n("0"),n("0"),n("0")));
  assertEquals(n("3120001.04"),r.estimatedTax());assertTrue(r.marginalRelief().signum()>0);
 }
 @Test void rejectsUnsupportedYearNegativeDeductionsAndSubPaise(){
  assertThrows(IllegalArgumentException.class,()->LlpTaxEstimate.calculate(new LlpTaxEstimate.Input(2027,n("0"),n("0"),n("0"),n("0"))));
  assertThrows(IllegalArgumentException.class,()->LlpTaxEstimate.calculate(new LlpTaxEstimate.Input(2026,n("5"),n("0"),n("-1"),n("0"))));
  assertThrows(IllegalArgumentException.class,()->LlpTaxEstimate.calculate(new LlpTaxEstimate.Input(2026,n("5.001"),n("0"),n("0"),n("0"))));
 }
}
