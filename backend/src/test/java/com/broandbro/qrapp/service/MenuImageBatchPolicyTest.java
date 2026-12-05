package com.broandbro.qrapp.service;
import com.broandbro.qrapp.exception.ImageProviderThrottleException;
import com.broandbro.qrapp.service.ai.MenuImageBatchService;
import org.junit.jupiter.api.Test;
import java.time.Instant;
import static org.assertj.core.api.Assertions.*;
class MenuImageBatchPolicyTest{
 @Test void respectsProviderDelayAndBackoff(){assertThat(MenuImageBatchService.backoffSeconds(1,120)).isGreaterThanOrEqualTo(120);assertThat(MenuImageBatchService.backoffSeconds(3,0)).isGreaterThanOrEqualTo(120);}
 @Test void distinguishesQuotaAndTemporaryRateLimit(){assertThat(ImageProviderThrottleException.requiresOperator(429,"insufficient_quota")).isTrue();assertThat(ImageProviderThrottleException.requiresOperator(429,"rate_limit_error")).isFalse();assertThat(ImageProviderThrottleException.requiresOperator(401,"invalid key")).isTrue();assertThat(ImageProviderThrottleException.retrySeconds("90",Instant.now())).isEqualTo(90);}
 @Test void onlyKnownEconomicalConfigurationHasEstimate(){assertThat(MenuImageBatchService.estimateUnit("gpt-image-2","low","1024x1024")).isEqualByComparingTo("0.006");assertThat(MenuImageBatchService.estimateUnit("gpt-image-2","high","1024x1024")).isNull();}
}
