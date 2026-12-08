package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.repository.AppSettingRepository;
import com.broandbro.qrapp.recommendation.service.FoodRelationshipPolicy.Family;
import com.broandbro.qrapp.recommendation.service.FoodRelationshipPolicy.Relationship;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

@Service
@RequiredArgsConstructor
public class FamilyRelationshipService {
    private final AppSettingRepository settings;
    public enum Decision { AUTOMATIC, ALLOW, BLOCK }
    public record Pair(Family from,Family to){}
    public record View(Family from,Family to,boolean defaultAllowed,Decision decision,boolean allowed){}
    public record Catalogue(List<Family> families,List<View> relationships){}
    private static String prefix(Long location){return "rec_family_rel_"+location+"_";}
    // Use a delimiter that cannot occur in a family identifier when decoding.
    private static String encodedKey(Long location,Pair pair){return prefix(location)+pair.from().name()+":"+pair.to().name();}
    private static boolean valid(Pair p){
        return p.from()!=null&&p.to()!=null&&p.from()!=Family.UNKNOWN&&p.to()!=Family.UNKNOWN&&p.from()!=p.to();
    }
    private static boolean allowCompatible(Pair p){return valid(p)&&!p.from().role().equals(p.to().role());}
    @Transactional(readOnly=true)
    public Map<Pair,Decision> overrides(Long location){
        String prefix=prefix(location);
        Map<Pair,Decision> map=new HashMap<>();
        for(AppSetting setting:settings.findByKeyStartingWith(prefix)){
            if(!setting.getKey().startsWith(prefix))continue;
            try{
                String[] parts=setting.getKey().substring(prefix.length()).split(":",-1);
                if(parts.length!=2)continue;
                Pair pair=new Pair(Family.valueOf(parts[0]),Family.valueOf(parts[1]));
                Decision decision=Decision.valueOf(setting.getValue());
                if(valid(pair)&&(decision==Decision.BLOCK||(decision==Decision.ALLOW&&allowCompatible(pair))))map.put(pair,decision);
            }catch(IllegalArgumentException|NullPointerException ignored){}
        }
        return map;
    }
    public static boolean blocked(Family from,Family to,Map<Pair,Decision> overrides){
        return overrides.get(new Pair(from,to))==Decision.BLOCK;
    }
    public static Optional<Relationship> relationship(Family from,Family to,Map<Pair,Decision> overrides){
        Pair pair=new Pair(from,to);
        if(!valid(pair)||blocked(from,to,overrides))return Optional.empty();
        var automatic=FoodRelationshipPolicy.relationship(from,to);
        if(overrides.get(pair)==Decision.ALLOW&&allowCompatible(pair))
            return automatic.isPresent()?automatic:Optional.of(new Relationship(from,to,60,"A complementary food pairing"));
        return automatic;
    }
    private static View view(Pair pair,Map<Pair,Decision> overrides){
        return new View(pair.from(),pair.to(),FoodRelationshipPolicy.relationship(pair.from(),pair.to()).isPresent(),
            overrides.getOrDefault(pair,Decision.AUTOMATIC),relationship(pair.from(),pair.to(),overrides).isPresent());
    }
    @Transactional(readOnly=true)
    public Catalogue catalogue(Long location){
        var overrides=overrides(location);
        Set<Pair> pairs=new HashSet<>(overrides.keySet());
        FoodRelationshipPolicy.relationships().forEach(r->pairs.add(new Pair(r.from(),r.to())));
        return new Catalogue(Arrays.stream(Family.values()).filter(f->f!=Family.UNKNOWN).toList(),
            pairs.stream().map(p->view(p,overrides)).sorted(Comparator.comparing((View v)->v.from().name()).thenComparing(v->v.to().name())).toList());
    }
    @Transactional
    public View set(Long location,Family from,Family to,Decision decision){
        Pair pair=new Pair(from,to);
        if(!valid(pair)||decision==null||(decision==Decision.ALLOW&&!allowCompatible(pair)))throw new IllegalArgumentException("invalid_family_relationship");
        String key=encodedKey(location,pair);
        if(decision==Decision.AUTOMATIC){settings.findById(key).ifPresent(settings::delete);return view(pair,Map.of());}
        AppSetting s=settings.findById(key).orElseGet(AppSetting::new);
        s.setKey(key);s.setValue(decision.name());s.setDescription("Location food family relationship override");
        settings.save(s);
        return view(pair,Map.of(pair,decision));
    }
}
