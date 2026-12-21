package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.exception.OrderValidationException;
import com.broandbro.qrapp.repository.AppSettingRepository;
import com.broandbro.qrapp.repository.LocationRepository;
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
        assertFalse(PreOrderScheduleService.validDate(rules,LocalDateTime.of(2027,1,4,12,30),LocalDateTime.of(2026,12,20,17,0)));
        assertFalse(PreOrderScheduleService.validDate(rules,LocalDateTime.of(2027,1,4,12,15),LocalDateTime.of(2026,12,20,17,0)));
        assertFalse(PreOrderScheduleService.validDate(rules,LocalDateTime.of(2026,12,26,12,30),LocalDateTime.of(2026,12,20,17,0)));
    }
    @Test void sevenCalendarDaysAndWeekendsAreHardLimits() {
        var rules = new PreOrderScheduleService.Rules(true,1,30,"18:00",true);
        var now = LocalDateTime.of(2026,12,21,12,0);
        assertTrue(PreOrderScheduleService.validDate(rules,now.plusDays(7),now));
        assertFalse(PreOrderScheduleService.validDate(rules,now.plusDays(8),now));
        assertFalse(PreOrderScheduleService.validDate(rules,now.plusDays(5),now));
        assertFalse(PreOrderScheduleService.validDate(rules,now.plusDays(6),now));
    }
    @Test void legacyCapacityDoesNotRestrictBookingsOrReschedules() {
        var settings=mock(AppSettingRepository.class);
        var locations=mock(LocationRepository.class);
        var service=new PreOrderScheduleService(settings,locations);
        when(locations.findByIdForPreOrderUpdate(12L)).thenReturn(Optional.of(new Location()));
        var legacy=new AppSetting(); legacy.setValue("true,1,30,18:00,false");
        when(settings.findById("pre_order_rules_12")).thenReturn(Optional.of(legacy));
        var location=new Location(); location.setActive(true);
        when(locations.findById(12L)).thenReturn(Optional.of(location));
        var pickup=BusinessTime.today().plusDays(3).atTime(12,30);
        while (pickup.getDayOfWeek() == DayOfWeek.SATURDAY || pickup.getDayOfWeek() == DayOfWeek.SUNDAY) pickup=pickup.plusDays(1);
        final var pickupAt=pickup;
        for(int i=0;i<350;i++) assertDoesNotThrow(()->service.reserve(12L,pickupAt,null));
        assertDoesNotThrow(()->service.reserve(12L,pickupAt,23L));
        var schedule=service.schedule(12L,pickupAt.toLocalDate());
        assertEquals(0,schedule.rules().capacity());
        assertTrue(schedule.slots().stream().allMatch(PreOrderScheduleService.Slot::available));
        assertFalse(service.schedule(12L,BusinessTime.today()).slots().stream().anyMatch(PreOrderScheduleService.Slot::available));
        assertEquals(0,service.update(12L,new PreOrderScheduleService.Rules(true,1,30,"18:00",false)).capacity());
        legacy.setValue("false,1,30,18:00,false");
        assertEquals("PREORDER_PAUSED",assertThrows(OrderValidationException.class,()->service.reserve(12L,pickupAt,null)).getErrorCode());
    }

    @Test void defaultPeriodsAreBreakfastLunchDinnerOnly() {
        var times = PreOrderScheduleService.slotTimes(PreOrderScheduleService.DEFAULT_PERIODS);
        assertEquals("breakfast", times.get(LocalTime.of(8,0)));
        assertEquals("lunch", times.get(LocalTime.of(14,0)));
        assertEquals("dinner", times.get(LocalTime.of(18,0)));
        assertNull(times.get(LocalTime.of(16,30)));
        for (String t : new String[]{"11:30","12:00","12:30","13:00","13:30","14:00","18:00","20:30"}) assertTrue(times.containsKey(LocalTime.parse(t)), t);
    }
    @Test void mealPeriodValidation() {
        var ok = PreOrderScheduleService.validatePeriods(java.util.List.of(
            new PreOrderScheduleService.MealPeriod(null,"Lunch","12:00","14:00",30),
            new PreOrderScheduleService.MealPeriod("","Early Breakfast","07:30","09:00",30)));
        assertEquals("early-breakfast", ok.get(0).id());
        assertEquals("lunch", ok.get(1).id());
        assertThrows(OrderValidationException.class, () -> PreOrderScheduleService.validatePeriods(java.util.List.of(
            new PreOrderScheduleService.MealPeriod("a","A","08:00","10:00",30),
            new PreOrderScheduleService.MealPeriod("b","B","10:00","11:00",30))));
        assertThrows(OrderValidationException.class, () -> PreOrderScheduleService.validatePeriods(java.util.List.of(
            new PreOrderScheduleService.MealPeriod("a","A","10:00","08:00",30))));
        assertThrows(OrderValidationException.class, () -> PreOrderScheduleService.validatePeriods(java.util.List.of(
            new PreOrderScheduleService.MealPeriod("a","A","08:00","10:00",7))));
    }
    @Test void dishesAreCheckedAgainstPickupPeriod() {
        var settings=mock(AppSettingRepository.class);
        var service=new PreOrderScheduleService(settings,mock(LocationRepository.class));
        when(settings.findById("pre_order_meal_periods_7")).thenReturn(Optional.empty());
        var thali=new com.broandbro.qrapp.entity.MenuItem(); thali.setName("Mini Thali"); thali.setPreorderMealPeriods("lunch");
        var sandwich=new com.broandbro.qrapp.entity.MenuItem(); sandwich.setName("Cheese Sandwich"); sandwich.setPreorderMealPeriods("breakfast,lunch");
        var breakfast=LocalDate.of(2027,1,4).atTime(8,30);
        var e=assertThrows(OrderValidationException.class,()->service.requireServedAt(7L,breakfast,java.util.List.of(thali,sandwich)));
        assertEquals("ITEM_NOT_SERVED_AT_PICKUP",e.getErrorCode());
        assertTrue(e.getMessage().contains("Mini Thali"));
        var unassigned = new com.broandbro.qrapp.entity.MenuItem(); unassigned.setName("Unassigned");
        assertThrows(OrderValidationException.class,()->service.requireServedAt(7L,breakfast,java.util.List.of(unassigned)));
        unassigned.setPreorderMealPeriods("evening");
        assertThrows(OrderValidationException.class,()->service.requireServedAt(7L,breakfast,java.util.List.of(unassigned)));
        assertDoesNotThrow(()->service.requireServedAt(7L,LocalDate.of(2027,1,4).atTime(12,30),java.util.List.of(thali,sandwich)));
    }
}
