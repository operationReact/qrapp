package com.broandbro.qrapp.recommendation.service;
import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.repository.AppSettingRepository;
import com.broandbro.qrapp.repository.MenuRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class RecommendationPairBlockService {
    private final AppSettingRepository settings;
    private final MenuRepository menu;
    public record Block(Long sourceItemId,Long targetItemId,String sourceName,String targetName){}
    private static String prefix(Long locationId){return "recommendation_pair_block_"+locationId+"_";}
    private static String key(Long locationId,Long source,Long target){return prefix(locationId)+source+"_"+target;}
    private record Pair(Long source,Long target){}
    private List<Pair> pairs(Long locationId){
        String prefix=prefix(locationId);
        return settings.findByKeyStartingWith(prefix).stream().flatMap(s->{
            if(!"true".equals(s.getValue())||!s.getKey().startsWith(prefix))return java.util.stream.Stream.empty();
            try {
                var parts=s.getKey().substring(prefix.length()).split("_",-1);
                if(parts.length!=2)return java.util.stream.Stream.empty();
                return java.util.stream.Stream.of(new Pair(Long.valueOf(parts[0]),Long.valueOf(parts[1])));
            } catch(NumberFormatException ex){return java.util.stream.Stream.empty();}
        }).toList();
    }
    @Transactional(readOnly=true)
    public Set<Long> blockedTargets(Long locationId,List<Long> basketIds){
        Set<Long> basket=new HashSet<>(basketIds);
        return pairs(locationId).stream().filter(p->basket.contains(p.source())).map(Pair::target).collect(Collectors.toSet());
    }
    @Transactional(readOnly=true)
    public List<Block> list(Long locationId){
        List<Pair> pairs=pairs(locationId);
        if(pairs.isEmpty())return List.of();
        List<Long> ids=pairs.stream().flatMap(p->java.util.stream.Stream.of(p.source(),p.target())).distinct().toList();
        Map<Long,MenuItem> items=menu.findByIdInAndLocationId(ids,locationId).stream().collect(Collectors.toMap(MenuItem::getId,i->i));
        return pairs.stream().map(p->new Block(p.source(),p.target(),
                items.containsKey(p.source())?items.get(p.source()).getName():"Removed item #"+p.source(),
                items.containsKey(p.target())?items.get(p.target()).getName():"Removed item #"+p.target()))
                .sorted(Comparator.comparing(Block::sourceName).thenComparing(Block::targetName)).toList();
    }
    @Transactional
    public Block block(Long locationId,Long source,Long target){
        if(source==null||target==null||source.equals(target))throw new IllegalArgumentException("invalid_pair");
        MenuItem a=menu.findByIdAndLocationId(source,locationId).orElseThrow(()->new IllegalArgumentException("invalid_pair"));
        MenuItem b=menu.findByIdAndLocationId(target,locationId).orElseThrow(()->new IllegalArgumentException("invalid_pair"));
        String key=key(locationId,source,target);
        AppSetting setting=settings.findById(key).orElseGet(AppSetting::new);
        setting.setKey(key);setting.setValue("true");setting.setDescription("Explicit recommendation exclusion for this location");
        settings.save(setting);
        return new Block(source,target,a.getName(),b.getName());
    }
    @Transactional
    public void unblock(Long locationId,Long source,Long target){
        settings.findById(key(locationId,source,target)).ifPresent(settings::delete);
    }
}
