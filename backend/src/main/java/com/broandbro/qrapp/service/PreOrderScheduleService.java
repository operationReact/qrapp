package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.exception.OrderValidationException;
import com.broandbro.qrapp.repository.AppSettingRepository;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.time.BusinessTime;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.List;

@Service
@RequiredArgsConstructor
public class PreOrderScheduleService {
    private final AppSettingRepository settings;
    private final LocationRepository locations;
    private final OrderRepository orders;
    public static final List<LocalTime> TIMES = List.of("11:30","12:00","12:30","13:00","13:30","14:00","16:00","17:00")
            .stream().map(LocalTime::parse).toList();
    public record Rules(boolean enabled, int leadDays, int capacity, String cutoff, boolean weekends) {}
    public record Slot(String time, int remaining) {}
    public record Schedule(Rules rules, LocalDate earliestDate, LocalDate date, List<Slot> slots) {}

    public static Rules defaults() { return new Rules(true, 1, 30, "18:00", true); }
    private String key(Long id) { return "pre_order_rules_" + id; }
    private Rules rules(Long id) {
        return settings.findById(key(id)).map(s -> {
            String[] v = s.getValue().split(",", -1);
            return new Rules(Boolean.parseBoolean(v[0]), Integer.parseInt(v[1]), Integer.parseInt(v[2]), v[3], Boolean.parseBoolean(v[4]));
        }).orElseGet(PreOrderScheduleService::defaults);
    }
    public static LocalDate earliestDate(Rules r, LocalDateTime now) {
        LocalDate date = now.toLocalDate().plusDays(r.leadDays());
        if (!now.toLocalTime().isBefore(LocalTime.parse(r.cutoff()))) date = date.plusDays(1);
        while (!r.weekends() && isWeekend(date)) date = date.plusDays(1);
        return date;
    }
    private static boolean isWeekend(LocalDate d) { return d.getDayOfWeek() == DayOfWeek.SATURDAY || d.getDayOfWeek() == DayOfWeek.SUNDAY; }
    public static boolean validDate(Rules r, LocalDateTime pickup, LocalDateTime now) {
        return pickup != null && pickup.isAfter(now) && !pickup.toLocalDate().isBefore(earliestDate(r, now))
                && (r.weekends() || !isWeekend(pickup.toLocalDate())) && TIMES.contains(pickup.toLocalTime());
    }
    private void lockLocation(Long id) {
        if (id == null || locations.findByIdForPreOrderUpdate(id).isEmpty())
            throw new OrderValidationException("LOCATION_REQUIRED", "Select a valid food court.");
    }
    @Transactional(readOnly = true)
    public Schedule schedule(Long id, LocalDate date) {
        if (id == null || locations.findById(id).filter(l -> Boolean.TRUE.equals(l.getActive())).isEmpty()) throw new OrderValidationException("LOCATION_REQUIRED", "Select a valid food court.");
        Rules r = rules(id);
        LocalDateTime now = BusinessTime.now();
        LocalDate first = earliestDate(r, now);
        LocalDate chosen = date == null ? first : date;
        List<Slot> slots = TIMES.stream().map(t -> {
            LocalDateTime pickup = chosen.atTime(t);
            int remaining = r.enabled() && validDate(r, pickup, now)
                ? Math.max(0, r.capacity() - (int)Math.min(Integer.MAX_VALUE, orders.countPreOrderReservations(id, pickup, OrderStatus.CANCELLED, 0L))) : 0;
            return new Slot(t.toString(), remaining);
        }).toList();
        return new Schedule(r, first, chosen, slots);
    }
    @Transactional
    public Rules update(Long id, Rules r) {
        lockLocation(id);
        if (r == null || r.leadDays() < 1 || r.leadDays() > 30 || r.capacity() < 1 || r.capacity() > 300
                || r.cutoff() == null || !r.cutoff().matches("[0-2][0-9]:[0-5][0-9]"))
            throw new OrderValidationException("INVALID_BOOKING_RULES", "Enter a valid lead time, capacity and daily cutoff.");
        try { LocalTime.parse(r.cutoff()); } catch (DateTimeException e) {
            throw new OrderValidationException("INVALID_BOOKING_RULES", "Enter a valid cutoff time.");
        }
        AppSetting setting = settings.findById(key(id)).orElseGet(AppSetting::new);
        setting.setKey(key(id));
        setting.setDescription("Location pre-order booking rules");
        setting.setValue(r.enabled()+","+r.leadDays()+","+r.capacity()+","+r.cutoff()+","+r.weekends());
        settings.save(setting);
        return r;
    }
    /** Serializes booking/capacity validation per food court, in the caller's transaction. */
    @Transactional
    public void reserve(Long id, LocalDateTime pickup, Long excludedOrderId) {
        lockLocation(id);
        Rules r = rules(id);
        if (!r.enabled()) throw new OrderValidationException("PREORDER_PAUSED", "Pre-orders are paused at this food court.");
        if (!validDate(r, pickup, BusinessTime.now()))
            throw new OrderValidationException("INVALID_PICKUP", "Choose an available future pickup date and slot.");
        if (orders.countPreOrderReservations(id, pickup, OrderStatus.CANCELLED, excludedOrderId == null ? 0L : excludedOrderId) >= r.capacity())
            throw new OrderValidationException("PICKUP_SLOT_FULL", "This pickup slot is full. Please choose another.");
    }
}
