package com.broandbro.qrapp.service;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class ProductMarginTest {
 @Test void missingCostNeverLooksLikeFullProfit(){
  assertNull(ProductCatalogService.profitMarginPercent(new BigDecimal("40"),BigDecimal.ZERO));
  assertNull(ProductCatalogService.profitMarginPercent(new BigDecimal("40"),null));
  assertNull(ProductCatalogService.profitMarginPercent(BigDecimal.ZERO,new BigDecimal("20")));
  assertEquals(0,new BigDecimal("50").compareTo(ProductCatalogService.profitMarginPercent(new BigDecimal("40"),new BigDecimal("20"))));
  assertTrue(ProductCatalogService.profitMarginPercent(new BigDecimal("40"),new BigDecimal("50")).signum()<0);
 }
}
