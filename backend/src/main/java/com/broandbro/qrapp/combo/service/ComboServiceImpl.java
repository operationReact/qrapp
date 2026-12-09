package com.broandbro.qrapp.combo.service;

import com.broandbro.qrapp.combo.dto.ComboCardResponse;
import com.broandbro.qrapp.combo.entity.Combo;
import com.broandbro.qrapp.combo.repository.ComboRepository;
import com.broandbro.qrapp.enums.ComboAvailabilityStatus;
import com.broandbro.qrapp.service.PricingService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ComboServiceImpl implements ComboService {
    private final ComboRepository comboRepo;
    private final ComboAvailabilityService availabilityService;
    private final PricingService pricingService;

    @Override
    public List<ComboCardResponse> getPublicCombos(Long locationId) {
        if (locationId == null) return List.of();
        return comboRepo.findAllPublicByLocation(locationId).stream()
            .filter(c -> !c.getItems().isEmpty() && c.getItems().stream().allMatch(i -> i.getMenuItem().getLocation()!=null && locationId.equals(i.getMenuItem().getLocation().getId())))
            .filter(c -> c.getSellableMenuItem() == null || (c.getSellableMenuItem().getLocation()!=null && locationId.equals(c.getSellableMenuItem().getLocation().getId())))
            .map(c -> card(c,locationId)).toList();
    }
    private ComboCardResponse card(Combo c,Long locationId) {
        var sku=c.getSellableMenuItem();
        var availability=availabilityService.computeAvailability(c);
        BigDecimal sale=sku==null?c.getComboPrice():pricingService.getCurrentSellingPrice(sku.getId());
        BigDecimal total=BigDecimal.ZERO;
        boolean valid=sku!=null && sale!=null && sale.signum()>0;
        for(var line:c.getItems()){
            var p=pricingService.getCurrentSellingPrice(line.getMenuItem().getId());
            if(p==null||p.signum()<=0){valid=false;break;}
            total=total.add(p.multiply(BigDecimal.valueOf(line.getQuantity())));
        }
        if(sale==null||sale.signum()<=0)sale=c.getComboPrice();
        valid=valid&&total.compareTo(sale)>0;
        if(!valid||!ComboAvailabilityService.isSellable(sku))availability=ComboAvailabilityStatus.UNAVAILABLE;
        var pct=valid?total.subtract(sale).multiply(BigDecimal.valueOf(100)).divide(total,2,RoundingMode.HALF_UP):BigDecimal.ZERO;
        var lines=c.getItems().stream().map(i->new ComboCardResponse.Item(i.getMenuItem().getId(),i.getMenuItem().getName(),i.getQuantity(),i.getMenuItem().getImageUrl())).toList();
        return new ComboCardResponse(c.getId(),c.getComboName(),sale,valid?total:null,pct,Boolean.TRUE.equals(c.getIsFeatured()),Boolean.TRUE.equals(c.getIsPreorderEligible()),availability,c.getComboType(),sku==null?c.getImageUrl():sku.getImageUrl(),c.getTimeSlot(),lines.stream().map(i->i.quantity()+" × "+i.name()).toList(),locationId,sku==null?null:sku.getId(),c.getDescription(),lines);
    }
}
