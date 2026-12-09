package com.broandbro.qrapp.combo.service;
import com.broandbro.qrapp.combo.dto.CuratedComboDtos.*;
import com.broandbro.qrapp.combo.entity.*;
import com.broandbro.qrapp.combo.repository.ComboRepository;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.enums.*;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.service.PricingService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.math.*;
import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class CuratedComboAdminService {
    private final ComboRepository combos;
    private final MenuRepository menus;
    private final PricingService pricing;
    @Transactional(readOnly=true)
    public List<Response> list(Long locationId){return combos.findAllManagedByLocation(locationId).stream().map(this::response).toList();}
    @Transactional
    public Response save(Long id,Long locationId,SaveRequest req,String actor){
        Combo c=id==null?new Combo():find(id,locationId);
        if(id!=null&&!Objects.equals(c.getVersion(),req.version()))throw conflict();
        MenuItem sku=item(req.sellableMenuItemId(),locationId);
        if(!isComboSku(sku))throw bad("Choose an existing Combo-category checkout product");
        combos.findBySellableMenuItemIdAndDeletedAtIsNull(sku.getId()).ifPresent(other->{
            if(!Objects.equals(other.getId(),id))throw bad("Checkout product already linked to another deal");
        });
        if(req.items()==null||req.items().size()<2||req.items().size()>12)throw bad("Choose two to twelve distinct items");
        Map<Long,MenuItem> selected=new LinkedHashMap<>();
        Map<Long,Integer> quantities=new LinkedHashMap<>();
        BigDecimal original=BigDecimal.ZERO;
        for(LineInput line:req.items()){
            if(line==null||line.menuItemId()==null||line.quantity()<1||line.quantity()>20)throw bad("Invalid component quantity");
            MenuItem mi=item(line.menuItemId(),locationId);
            if(mi.getId().equals(sku.getId())||isComboSku(mi)||selected.putIfAbsent(mi.getId(),mi)!=null)throw bad("Choose distinct individual items");
            quantities.put(mi.getId(),line.quantity());
            original=original.add(price(mi).multiply(BigDecimal.valueOf(line.quantity())));
        }
        BigDecimal deal=price(sku);
        if(deal.compareTo(original)>=0||original.compareTo(new BigDecimal("99999999.99"))>0)throw bad("Combo price must be below the valid component total");
        if(req.active()&&(!ComboAvailabilityService.isSellable(sku)||selected.values().stream().anyMatch(mi->!ComboAvailabilityService.isSellable(mi))))throw bad("All items must be available to publish");
        boolean veg=selected.values().stream().allMatch(mi->Boolean.TRUE.equals(mi.getIsVeg()));
        if(veg!=Boolean.TRUE.equals(sku.getIsVeg()))throw bad("Checkout product vegetarian classification must match the components");
        String name=req.name().trim();
        c.setComboName(name);c.setShortName(name.substring(0,Math.min(60,name.length())));c.setDescription(req.description());
        c.setSellableMenuItem(sku);c.setCategory(sku.getCategory());c.setImageUrl(sku.getImageUrl());
        c.setComboType(veg?ComboType.VEG:selected.values().stream().allMatch(mi->Boolean.FALSE.equals(mi.getIsVeg()))?ComboType.NON_VEG:ComboType.MIXED);
        c.setOriginalPrice(original);c.setComboPrice(deal);c.setSavingsPercentage(original.subtract(deal).multiply(BigDecimal.valueOf(100)).divide(original,2,RoundingMode.HALF_UP));
        c.setTimeSlot(TimeSlot.FULL_DAY);c.setIsActive(req.active());c.setStatus(req.active()?ComboStatus.ACTIVE:ComboStatus.INACTIVE);
        c.setDisplayPriority(req.displayPriority());c.setUpdatedBy(actor);if(id==null)c.setCreatedBy(actor);
        c.getItems().removeIf(i->!selected.containsKey(i.getMenuItem().getId()));
        int order=0;
        for(var entry:selected.entrySet()){
            ComboItem child=c.getItems().stream().filter(i->i.getMenuItem().getId().equals(entry.getKey())).findFirst().orElse(null);
            if(child==null){child=new ComboItem();child.setCombo(c);child.setMenuItem(entry.getValue());c.getItems().add(child);}
            child.setQuantity(quantities.get(entry.getKey()));child.setSortOrder(order++);
        }
        c.getItems().sort(Comparator.comparing(ComboItem::getSortOrder));
        return response(combos.saveAndFlush(c));
    }
    @Transactional
    public void delete(Long id,Long locationId,Long version,String actor){
        Combo c=find(id,locationId);if(!Objects.equals(c.getVersion(),version))throw conflict();
        c.setDeletedAt(Instant.now());c.setStatus(ComboStatus.DELETED);c.setIsActive(false);c.setUpdatedBy(actor);combos.saveAndFlush(c);
    }
    private Combo find(Long id,Long locationId){
        Combo c=combos.findActiveByIdAndLocation(id,locationId).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Combo not found"));
        if(c.getSellableMenuItem()!=null&&!locationId.equals(c.getSellableMenuItem().getLocation().getId()))throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Combo not found");
        return c;
    }
    private MenuItem item(Long id,Long locationId){
        MenuItem mi=menus.findByIdAndLocationId(id,locationId).orElseThrow(()->bad("Menu item not found at this location"));
        if(Boolean.TRUE.equals(mi.getIsDeleted()))throw bad("Deleted items cannot be selected");return mi;
    }
    private boolean isComboSku(MenuItem i){return i.getCategory()!=null&&i.getCategory().getName()!=null&&i.getCategory().getName().toLowerCase(Locale.ROOT).contains("combo");}
    private BigDecimal price(MenuItem i){
        BigDecimal p=pricing.getCurrentSellingPrice(i.getId());if(p==null||p.signum()<=0)throw bad("Configure a positive price for "+i.getName());return p.setScale(2,RoundingMode.HALF_UP);
    }
    private Response response(Combo c){
        var sku=c.getSellableMenuItem();
        var lines=c.getItems().stream().map(i->new Line(i.getMenuItem().getId(),i.getMenuItem().getName(),i.getQuantity(),pricing.getCurrentSellingPrice(i.getMenuItem().getId()))).toList();
        var total=lines.stream().map(l->(l.unitPrice()==null?BigDecimal.ZERO:l.unitPrice()).multiply(BigDecimal.valueOf(l.quantity()))).reduce(BigDecimal.ZERO,BigDecimal::add);
        return new Response(c.getId(),c.getVersion(),c.getComboName(),c.getDescription(),sku==null?null:sku.getId(),sku==null?c.getComboPrice():pricing.getCurrentSellingPrice(sku.getId()),total,sku==null?c.getImageUrl():sku.getImageUrl(),Boolean.TRUE.equals(c.getIsActive())&&c.getStatus()==ComboStatus.ACTIVE,c.getDisplayPriority(),lines);
    }
    private ResponseStatusException bad(String msg){return new ResponseStatusException(HttpStatus.BAD_REQUEST,msg);}
    private ResponseStatusException conflict(){return new ResponseStatusException(HttpStatus.CONFLICT,"Combo changed; reload before saving");}
}
