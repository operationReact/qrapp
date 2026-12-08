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
    // The existing setting remains one atomic value, retaining the preferred
    // intensity when disabled. Legacy OFF values continue to mean disabled.
    public record Policy(Mode mode,int maxResults,int percent,int smallBasketCap,boolean enabled,Mode preferredMode) {}
    private record State(boolean enabled,Mode preferred) {
        Mode effective(){return enabled?preferred:Mode.OFF;}
        Policy response(){var m=effective();return new Policy(m,m.maxResults(),m.percent(),m.smallBasketCap(),enabled,preferred);}
        String value(){return enabled?preferred.name():"OFF:"+preferred.name();}
    }
    private static String key(Long locationId){
        if(locationId==null||locationId<=0)throw new IllegalArgumentException("locationId_required");
        return "recommendation_policy_"+locationId;
    }
    private static State parse(String value){
        if("BALANCED".equals(value))return new State(true,Mode.BALANCED);
        if("GENTLE".equals(value))return new State(true,Mode.GENTLE);
        if("OFF:GENTLE".equals(value))return new State(false,Mode.GENTLE);
        // Includes legacy OFF, OFF:BALANCED and malformed values.
        return new State(false,Mode.BALANCED);
    }
    private State read(Long locationId){
        return settings.findById(key(locationId)).map(s->parse(s.getValue())).orElse(new State(true,Mode.BALANCED));
    }
    @Transactional(readOnly=true)
    public Mode mode(Long locationId){return read(locationId).effective();}
    @Transactional(readOnly=true)
    public Policy get(Long locationId){return read(locationId).response();}
    @Transactional
    public Policy set(Long locationId,Mode mode){
        if(mode==null)throw new IllegalArgumentException("mode_required");
        State previous=read(locationId);
        // Changing intensity must never silently turn an explicitly disabled engine on.
        return write(locationId,mode==Mode.OFF?new State(false,previous.preferred()):new State(previous.enabled(),mode));
    }
    @Transactional
    public Policy setEnabled(Long locationId,boolean enabled){
        return write(locationId,new State(enabled,read(locationId).preferred()));
    }
    private Policy write(Long locationId,State state){
        String key=key(locationId);
        AppSetting setting=settings.findById(key).orElseGet(AppSetting::new);
        setting.setKey(key);
        setting.setDescription("Recommendation master flag and preferred mode for location "+locationId);
        setting.setValue(state.value());
        settings.save(setting);
        return state.response();
    }
}
