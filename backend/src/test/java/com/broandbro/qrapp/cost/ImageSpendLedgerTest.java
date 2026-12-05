package com.broandbro.qrapp.cost;
import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import static org.assertj.core.api.Assertions.*;
class ImageSpendLedgerTest{
 @Test void scopeIsRestoredAndSharedIsNotAssigned(){assertThat(ImageSpendContext.current().locationId()).isNull();ImageSpendContext.with(12L,"MENU_BATCH",1L,9L,()->{assertThat(ImageSpendContext.current().batchId()).isEqualTo(9L);ImageSpendContext.with(null,"SHARED_PRODUCT",2L,null,()->{assertThat(ImageSpendContext.current().locationId()).isNull();return null;});assertThat(ImageSpendContext.current().locationId()).isEqualTo(12L);return null;});assertThat(ImageSpendContext.current().locationId()).isNull();}
 @Test void unknownModelsAreNotPriced(){assertThat(ImageSpendLedger.outputEstimate("gpt-image-2","low","1024x1024",1)).isEqualByComparingTo("0.006");assertThat(ImageSpendLedger.outputEstimate("gpt-image-2","high","1024x1024",1)).isNull();assertThat(ImageSpendLedger.outputEstimate("gpt-image-2","low","1024x1024",0)).isNull();}
 @Test void periodBoundariesUseUtc(){var d=LocalDate.of(2026,12,5);assertThat(AdminCostService.fromDate("month",d)).isEqualTo(LocalDate.of(2026,12,1));assertThat(AdminCostService.fromDate("previous",d)).isEqualTo(LocalDate.of(2026,11,1));assertThatThrownBy(()->AdminCostService.fromDate("unknown",d)).isInstanceOf(IllegalArgumentException.class);}
}
