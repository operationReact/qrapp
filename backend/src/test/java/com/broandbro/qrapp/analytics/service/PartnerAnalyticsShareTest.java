package com.broandbro.qrapp.analytics.service;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class PartnerAnalyticsShareTest {
 @Test void sharesAreNotGrowthRates() {
   assertEquals(new BigDecimal("3.77"),PartnerAnalyticsService.share(BigDecimal.valueOf(18),BigDecimal.valueOf(477)));
   assertEquals(new BigDecimal("100.00"),PartnerAnalyticsService.share(BigDecimal.TEN,BigDecimal.TEN));
   assertEquals(new BigDecimal("0.00"),PartnerAnalyticsService.share(BigDecimal.ZERO,BigDecimal.TEN));
   assertNull(PartnerAnalyticsService.share(BigDecimal.ZERO,BigDecimal.ZERO));
 }
}
