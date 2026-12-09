package com.broandbro.qrapp.combo.service;

import com.broandbro.qrapp.combo.dto.CuratedComboDtos.*;
import com.broandbro.qrapp.combo.entity.Combo;
import com.broandbro.qrapp.combo.repository.ComboRepository;
import com.broandbro.qrapp.entity.*;
import com.broandbro.qrapp.enums.ComboStatus;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.service.PricingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class CuratedComboAdminServiceTest {
    private final ComboRepository combos=mock(ComboRepository.class);
    private final MenuRepository menu=mock(MenuRepository.class);
    private final PricingService pricing=mock(PricingService.class);
    private final CuratedComboAdminService service=new CuratedComboAdminService(combos,menu,pricing);
    @BeforeEach void setup(){
        Location loc=new Location();loc.setId(1L);
        Category comboCategory=new Category();comboCategory.setName("Combos");
        Category food=new Category();food.setName("Lunch");
        for(long id=1;id<=3;id++){
            MenuItem item=new MenuItem();item.setId(id);item.setName("Meal "+id);item.setCategory(id==1?comboCategory:food);
            item.setLocation(loc);item.setAvailable(true);item.setIsVeg(true);
            when(menu.findByIdAndLocationId(id,1L)).thenReturn(Optional.of(item));
        }
        when(pricing.getCurrentSellingPrice(1L)).thenReturn(new BigDecimal("99"));
        when(pricing.getCurrentSellingPrice(2L)).thenReturn(new BigDecimal("60"));
        when(pricing.getCurrentSellingPrice(3L)).thenReturn(new BigDecimal("50"));
        when(combos.saveAndFlush(any(Combo.class))).thenAnswer(inv->{Combo c=inv.getArgument(0);c.setId(10L);c.setVersion(0L);return c;});
    }
    private SaveRequest req(List<LineInput> lines){return new SaveRequest("Lunch combo","Meal and drink",1L,lines,true,0,null);}
    @Test void computesPriceAndQuantitiesFromExistingMenuProducts(){
        var result=service.save(null,1L,req(List.of(new LineInput(2L,2),new LineInput(3L,1))),"admin");
        assertThat(result.comboPrice()).isEqualByComparingTo("99");
        assertThat(result.originalPrice()).isEqualByComparingTo("170");
        assertThat(result.sellableMenuItemId()).isEqualTo(1L);
        assertThat(result.items()).hasSize(2);
        verify(combos).saveAndFlush(argThat(c->c.getStatus()==ComboStatus.ACTIVE&&c.getItems().get(0).getQuantity()==2));
    }
    @Test void rejectsCrossLocationComponents(){
        assertThatThrownBy(()->service.save(null,1L,req(List.of(new LineInput(2L,1),new LineInput(8L,1))),"admin")).isInstanceOf(ResponseStatusException.class);
        verify(combos,never()).saveAndFlush(any());
    }
    @Test void rejectsDuplicateComponents(){
        assertThatThrownBy(()->service.save(null,1L,req(List.of(new LineInput(2L,1),new LineInput(2L,1))),"admin")).isInstanceOf(ResponseStatusException.class);
        verify(combos,never()).saveAndFlush(any());
    }
    @Test void rejectsPriceThatIsNotADiscount(){
        when(pricing.getCurrentSellingPrice(1L)).thenReturn(new BigDecimal("115"));
        assertThatThrownBy(()->service.save(null,1L,req(List.of(new LineInput(2L,1),new LineInput(3L,1))),"admin")).isInstanceOf(ResponseStatusException.class);
        verify(combos,never()).saveAndFlush(any());
    }
}
