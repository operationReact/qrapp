package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.exception.OrderValidationException;
import com.broandbro.qrapp.repository.AppSettingRepository;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.time.BusinessTime;
import java.time.*;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PreOrderScheduleServiceTest {
    @Test void cutoffAndWeekendRules() {
        var rules = new PreOrderScheduleService.Rules(true,1,30,"18:00",false);
        assertEquals(LocalDate.of(2026,12,21),PreOrderScheduleService.earliestDate(rules,LocalDateTime.of(2026,12,18,17,59)));
        assertEquals(LocalDate.of(2026,12,22),PreOrderScheduleService.earliestDate(rules,LocalDateTime.of(2026,12,20,18,0)));
        assertTrue(PreOrderScheduleService.validDate(rules,LocalDateTime.of(2027,1,4,12,30),LocalDateTime.of(2026,12,20,17,0)));
        assertFalse(PreOrderScheduleService.validDate(rules,LocalDateTime.of(2027,1,4,12,15),LocalDateTime.of(2026,12,20,17,0)));
        assertFalse(PreOrderScheduleService.validDate(rules,LocalDateTime.of(2026,12,26,12,30),LocalDateTime.of(2026,12,20,17,0)));
    }
    @Test void capacityIsCheckedUnderLocationLockAndExcludesRescheduledOrder() {
        var settings=mock(AppSettingRepository.class);
        var locations=mock(LocationRepository.class);
        var orders=mock(OrderRepository.class);
        var service=new PreOrderScheduleService(settings,locations,orders);
        when(locations.findByIdForPreOrderUpdate(12L)).thenReturn(Optional.of(new Location()));
        when(settings.findById("pre_order_rules_12")).thenReturn(Optional.empty());
        var pickup=BusinessTime.today().plusDays(5).atTime(12,30);
        when(orders.countPreOrderReservations(12L,pickup,OrderStatus.CANCELLED,0L)).thenReturn(30L);
        assertEquals("PICKUP_SLOT_FULL",assertThrows(OrderValidationException.class,()->service.reserve(12L,pickup,null)).getErrorCode());
        verify(locations).findByIdForPreOrderUpdate(12L);
        when(orders.countPreOrderReservations(12L,pickup,OrderStatus.CANCELLED,23L)).thenReturn(29L);
        assertDoesNotThrow(()->service.reserve(12L,pickup,23L));
    }
}
