package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.classification.dto.ClassificationDtos.ItemClassificationResponse;
import com.broandbro.qrapp.recommendation.service.FoodRelationshipPolicy.Family;
import java.time.*;
import java.util.*;

/** Soft ranking context for the current India-only food-court catalogue.
 * No client-supplied clock; no time restriction on ordering or candidate eligibility.
 */
public final class MealTimeContext {
    private MealTimeContext(){}
    public static final ZoneId ZONE=ZoneId.of("Asia/Kolkata");
    public enum Period { BREAKFAST,LUNCH,SNACK,DINNER,LATE_NIGHT }
    public static Period at(Instant instant){
        int hour=instant.atZone(ZONE).getHour();
        if(hour>=6&&hour<11)return Period.BREAKFAST;
        if(hour>=11&&hour<15)return Period.LUNCH;
        if(hour>=15&&hour<18)return Period.SNACK;
        if(hour>=18&&hour<23)return Period.DINNER;
        return Period.LATE_NIGHT;
    }
    /** Explicit recognized meal labels take precedence; unlabelled items use
     * only a small inferred preference. Unknown labels and Anytime are neutral.
     */
    public static int score(Period period,ItemClassificationResponse classification,Family family){
        Set<String> tags=new HashSet<>();
        if(classification!=null&&classification.getMealTypes()!=null)
            classification.getMealTypes().stream().filter(Objects::nonNull)
                    .filter(t->t.isActive()&&t.getName()!=null)
                    .forEach(t->tags.add(t.getName().trim().toUpperCase(Locale.ROOT)));
        if(tags.contains("ANYTIME"))return 0;
        Set<String> known=new HashSet<>(tags);
        known.retainAll(Set.of("BREAKFAST","LUNCH","SNACK","DINNER"));
        if(!known.isEmpty()){
            if(period==Period.LATE_NIGHT)return 0;
            return known.contains(period.name())?8:-4;
        }
        if(!tags.isEmpty())return 0;
        return switch(period){
            case BREAKFAST -> Set.of(Family.TEA,Family.COFFEE,Family.DOSA_IDLI,Family.CHUTNEY,Family.SAMBAR,Family.BAKERY).contains(family)?3:0;
            case LUNCH,DINNER -> Set.of(Family.RAITA,Family.CURRY,Family.PAPAD,Family.LASSI).contains(family)?3:0;
            case SNACK -> Set.of(Family.TEA,Family.COFFEE,Family.SNACK,Family.BAKERY).contains(family)?3:0;
            case LATE_NIGHT -> 0;
        };
    }
}
