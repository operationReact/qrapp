package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.enums.ProductType;
import com.broandbro.qrapp.repository.AppSettingRepository;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.recommendation.service.FoodRelationshipPolicy.Family;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

@Service
@RequiredArgsConstructor
public class ProductFamilyService {
    private final AppSettingRepository settings;
    private final MenuRepository menu;
    private static String prefix(Long locationId){return "recommendation_family_"+locationId+"_";}
    private static String key(Long locationId,Long itemId){return prefix(locationId)+itemId;}
    public record ProductFamily(Long itemId,String name,Family inferredFamily,Family effectiveFamily,Family overrideFamily,boolean combo){}
    public record Catalogue(List<Family> families,List<ProductFamily> items,boolean truncated){}
    @Transactional(readOnly=true)
    public Map<Long,Family> overrides(Long locationId){
        String prefix=prefix(locationId);
        Map<Long,Family> result=new HashMap<>();
        for(AppSetting s:settings.findByKeyStartingWith(prefix)){
            if(!s.getKey().startsWith(prefix))continue;
            try{result.put(Long.valueOf(s.getKey().substring(prefix.length())),Family.valueOf(s.getValue()));}
            catch(IllegalArgumentException|NullPointerException ignored){/* Ignore malformed historical configuration. */}
        }
        return result;
    }
    public static Family resolve(MenuItem item,Map<Long,Family> overrides){
        if(item==null||RecommendationEngineService.isCombo(item))return Family.UNKNOWN;
        return overrides.getOrDefault(item.getId(),FoodRelationshipPolicy.family(item));
    }
    private static ProductFamily view(MenuItem item,Map<Long,Family> overrides){
        boolean combo=RecommendationEngineService.isCombo(item);
        return new ProductFamily(item.getId(),item.getName(),FoodRelationshipPolicy.family(item),resolve(item,overrides),overrides.get(item.getId()),combo);
    }
    @Transactional(readOnly=true)
    public Catalogue catalogue(Long locationId){
        var overrides=overrides(locationId);
        var items=menu.findVisibleByLocationAndProductType(locationId,ProductType.PREPARED_FOOD,PageRequest.of(0,501));
        return new Catalogue(List.of(Family.values()),items.stream().limit(500).map(i->view(i,overrides)).toList(),items.size()>500);
    }
    @Transactional
    public ProductFamily set(Long locationId,Long itemId,Family family){
        MenuItem item=menu.findByIdAndLocationId(itemId,locationId).orElseThrow(()->new IllegalArgumentException("invalid_item"));
        if(Boolean.TRUE.equals(item.getIsDeleted())||RecommendationEngineService.isCombo(item)||item.getProductType()!=ProductType.PREPARED_FOOD)
            throw new IllegalArgumentException("invalid_item");
        String key=key(locationId,itemId);
        if(family==null){settings.findById(key).ifPresent(settings::delete);return view(item,Map.of());}
        AppSetting s=settings.findById(key).orElseGet(AppSetting::new);
        s.setKey(key);s.setValue(family.name());s.setDescription("Product recommendation family override");
        settings.save(s);
        return view(item,Map.of(itemId,family));
    }
}
