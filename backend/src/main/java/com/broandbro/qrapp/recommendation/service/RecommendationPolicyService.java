package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.repository.AppSettingRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;

/** One location-specific setting. No row means existing balanced defaults. */
@Service
@RequiredArgsConstructor
public class RecommendationPolicyService {
    private final AppSettingRepository settings;
    public enum Mode {
        OFF(0,0,0), GENTLE(1,20,20), BALANCED(2,30,30);
        private final int maxResults;
        private final int percent;
        private final int smallBasketCap;
        Mode(int maxResults,int percent,int smallBasketCap) {
            this.maxResults=maxResults;this.percent=percent;this.smallBasketCap=smallBasketCap;
        }
        public int maxResults(){return maxResults;}
        public int percent(){return percent;}
        public int smallBasketCap(){return smallBasketCap;}
        public BigDecimal budget(BigDecimal subtotal) {
            if(this==OFF)return BigDecimal.ZERO;
            return subtotal.compareTo(BigDecimal.valueOf(100))<0 ? BigDecimal.valueOf(smallBasketCap)
                    : subtotal.multiply(BigDecimal.valueOf(percent,2));
        }
    }
    public record Policy(Mode mode,int maxResults,int percent,int smallBasketCap) {
        static Policy of(Mode mode){return new Policy(mode,mode.maxResults(),mode.percent(),mode.smallBasketCap());}
    }
    private static String key(Long locationId){
        if(locationId==null||locationId<=0)throw new IllegalArgumentException("locationId_required");
        return "recommendation_policy_"+locationId;
    }
    @Transactional(readOnly=true)
    public Mode mode(Long locationId){
        return settings.findById(key(locationId)).map(s->{
            try{return Mode.valueOf(s.getValue());}
            catch(IllegalArgumentException|NullPointerException invalid){return Mode.OFF;}
        }).orElse(Mode.BALANCED);
    }
    @Transactional(readOnly=true)
    public Policy get(Long locationId){return Policy.of(mode(locationId));}
    @Transactional
    public Policy set(Long locationId,Mode mode){
        if(mode==null)throw new IllegalArgumentException("mode_required");
        String key=key(locationId);
        AppSetting setting=settings.findById(key).orElseGet(AppSetting::new);
        setting.setKey(key);
        setting.setDescription("Recommendation mode for location "+locationId);
        setting.setValue(mode.name());
        settings.save(setting);
        return Policy.of(mode);
    }
}
