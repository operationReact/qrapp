package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.exception.OrderValidationException;
import com.broandbro.qrapp.repository.AppSettingRepository;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.time.BusinessTime;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service
@RequiredArgsConstructor
public class PreOrderScheduleService {
    private final AppSettingRepository settings;
    private final LocationRepository locations;
    private final OrderRepository orders;
    private static final ObjectMapper JSON = new ObjectMapper();

    public record Rules(boolean enabled, int leadDays, int capacity, String cutoff, boolean weekends) {}
    /** A serving window, e.g. Lunch 11:30–14:00 with a pickup slot every 30 minutes (end inclusive). */
    public record MealPeriod(String id, String name, String start, String end, int intervalMinutes) {}
    public record Slot(String time, int remaining, String period) {}
    public record Schedule(Rules rules, LocalDate earliestDate, LocalDate date, List<MealPeriod> periods, List<Slot> slots, LocalDate maxDate) {}

    public static Rules defaults() { return new Rules(true, 1, 30, "18:00", false); }
    /** Fixed meal categories; location administrators can adjust their serving times. */
    public static final List<MealPeriod> DEFAULT_PERIODS = List.of(
            new MealPeriod("breakfast", "Breakfast", "08:00", "10:30", 30),
            new MealPeriod("lunch", "Lunch", "11:30", "14:00", 30),
            new MealPeriod("dinner", "Dinner", "18:00", "20:30", 30));
    private static final Set<Integer> INTERVALS = Set.of(15, 20, 30, 45, 60, 90, 120);

    private String key(Long id) { return "pre_order_rules_" + id; }
    private String periodsKey(Long id) { return "pre_order_meal_periods_" + id; }
    private Rules rules(Long id) {
        return settings.findById(key(id)).map(s -> {
            String[] v = s.getValue().split(",", -1);
            return new Rules(Boolean.parseBoolean(v[0]), Integer.parseInt(v[1]), Integer.parseInt(v[2]), v[3], false);
        }).orElseGet(PreOrderScheduleService::defaults);
    }

    public List<MealPeriod> periods(Long id) {
        return settings.findById(periodsKey(id)).map(s -> {
            try {
                List<MealPeriod> stored = JSON.readValue(s.getValue(), new TypeReference<List<MealPeriod>>() {});
                // Ignore retired/custom meal ids; retain valid serving windows for canonical meals.
                List<MealPeriod> canonical = DEFAULT_PERIODS.stream().map(def -> stored.stream()
                        .filter(p -> def.id().equals(p.id())).findFirst()
                        .map(p -> new MealPeriod(def.id(), def.name(), p.start(), p.end(), p.intervalMinutes()))
                        .orElse(def)).toList();
                return validatePeriods(canonical);
            }
            catch (Exception e) { return DEFAULT_PERIODS; }
        }).orElse(DEFAULT_PERIODS);
    }

    /** Every pickup time in the given periods, in order, paired with its period id. */
    public static LinkedHashMap<LocalTime, String> slotTimes(List<MealPeriod> periods) {
        LinkedHashMap<LocalTime, String> times = new LinkedHashMap<>();
        periods.stream().sorted(Comparator.comparing(p -> LocalTime.parse(p.start()))).forEach(p -> {
            LocalTime end = LocalTime.parse(p.end());
            for (LocalTime t = LocalTime.parse(p.start()); !t.isAfter(end); t = t.plusMinutes(p.intervalMinutes())) {
                times.putIfAbsent(t, p.id());
                if (t.plusMinutes(p.intervalMinutes()).isBefore(t)) break; // wrapped past midnight
            }
        });
        return times;
    }

    public static LocalDate earliestDate(Rules r, LocalDateTime now) {
        LocalDate date = now.toLocalDate().plusDays(r.leadDays());
        if (!now.toLocalTime().isBefore(LocalTime.parse(r.cutoff()))) date = date.plusDays(1);
        while (isWeekend(date)) date = date.plusDays(1);
        return date;
    }
    private static boolean isWeekend(LocalDate d) { return d.getDayOfWeek() == DayOfWeek.SATURDAY || d.getDayOfWeek() == DayOfWeek.SUNDAY; }
    public static boolean validDate(Rules r, LocalDateTime pickup, LocalDateTime now) {
        return validDate(r, pickup, now, DEFAULT_PERIODS);
    }
    public static boolean validDate(Rules r, LocalDateTime pickup, LocalDateTime now, List<MealPeriod> periods) {
        return pickup != null && pickup.isAfter(now) && !pickup.toLocalDate().isBefore(earliestDate(r, now))
                && !pickup.toLocalDate().isAfter(now.toLocalDate().plusDays(7))
                && !isWeekend(pickup.toLocalDate()) && slotTimes(periods).containsKey(pickup.toLocalTime());
    }

    /** Explicit meal assignments; empty means not yet configured. */
    public static List<String> parsePeriodIds(String value) {
        if (value == null || value.isBlank()) return List.of();
        return Arrays.stream(value.split(",")).map(String::trim).filter(s -> !s.isEmpty()).distinct().toList();
    }
    /** The dish's active meal assignments; empty means not eligible for any meal. */
    public static List<String> activePeriodIds(MenuItem item, List<MealPeriod> periods) {
        Set<String> known = new HashSet<>();
        periods.forEach(p -> known.add(p.id()));
        return parsePeriodIds(item.getPreorderMealPeriods()).stream().filter(known::contains).toList();
    }
    public static boolean servedIn(MenuItem item, String periodId, List<MealPeriod> periods) {
        List<String> ids = activePeriodIds(item, periods);
        return periodId != null && ids.contains(periodId);
    }

    /** The period a pickup time belongs to at this food court, or null when the time is not a slot. */
    public MealPeriod periodAt(Long locationId, LocalTime time) {
        List<MealPeriod> all = periods(locationId);
        String id = time == null ? null : slotTimes(all).get(time);
        return all.stream().filter(p -> p.id().equals(id)).findFirst().orElse(null);
    }

    /** Rejects dishes not served in the pickup's meal period. */
    public void requireServedAt(Long locationId, LocalDateTime pickup, Collection<MenuItem> items) {
        List<MealPeriod> all = periods(locationId);
        String id = pickup == null ? null : slotTimes(all).get(pickup.toLocalTime());
        MealPeriod period = all.stream().filter(p -> p.id().equals(id)).findFirst().orElse(null);
        if (period == null) return; // reserve() already rejects times that are not slots
        List<String> blocked = items.stream().filter(i -> !servedIn(i, period.id(), all)).map(MenuItem::getName).distinct().toList();
        if (!blocked.isEmpty())
            throw new OrderValidationException("ITEM_NOT_SERVED_AT_PICKUP",
                    String.join(", ", blocked) + (blocked.size() == 1 ? " is" : " are") + " not served at " + period.name() + ". Choose another time or remove "
                            + (blocked.size() == 1 ? "it." : "them."));
    }

    private void lockLocation(Long id) {
        if (id == null || locations.findByIdForPreOrderUpdate(id).isEmpty())
            throw new OrderValidationException("LOCATION_REQUIRED", "Select a valid food court.");
    }
    @Transactional(readOnly = true)
    public Schedule schedule(Long id, LocalDate date) {
        if (id == null || locations.findById(id).filter(l -> Boolean.TRUE.equals(l.getActive())).isEmpty()) throw new OrderValidationException("LOCATION_REQUIRED", "Select a valid food court.");
        Rules r = rules(id);
        List<MealPeriod> periods = periods(id);
        LocalDateTime now = BusinessTime.now();
        LocalDate first = earliestDate(r, now);
        LocalDate chosen = date == null ? first : date;
        List<Slot> slots = slotTimes(periods).entrySet().stream().map(e -> {
            LocalDateTime pickup = chosen.atTime(e.getKey());
            int remaining = r.enabled() && validDate(r, pickup, now, periods)
                ? Math.max(0, r.capacity() - (int)Math.min(Integer.MAX_VALUE, orders.countPreOrderReservations(id, pickup, OrderStatus.CANCELLED, 0L))) : 0;
            return new Slot(e.getKey().toString(), remaining, e.getValue());
        }).toList();
        return new Schedule(r, first, chosen, periods, slots, now.toLocalDate().plusDays(7));
    }
    @Transactional
    public Rules update(Long id, Rules r) {
        lockLocation(id);
        if (r == null || r.leadDays() < 1 || r.leadDays() > 7 || r.capacity() < 1 || r.capacity() > 300
                || r.cutoff() == null || !r.cutoff().matches("[0-2][0-9]:[0-5][0-9]"))
            throw new OrderValidationException("INVALID_BOOKING_RULES", "Enter a valid lead time, capacity and daily cutoff.");
        try { LocalTime.parse(r.cutoff()); } catch (DateTimeException e) {
            throw new OrderValidationException("INVALID_BOOKING_RULES", "Enter a valid cutoff time.");
        }
        AppSetting setting = settings.findById(key(id)).orElseGet(AppSetting::new);
        setting.setKey(key(id));
        setting.setDescription("Location pre-order booking rules");
        setting.setValue(r.enabled()+","+r.leadDays()+","+r.capacity()+","+r.cutoff()+",false");
        settings.save(setting);
        return new Rules(r.enabled(), r.leadDays(), r.capacity(), r.cutoff(), false);
    }

    /** Checks names, times and overlaps; returns the periods sorted by start time. */
    public static List<MealPeriod> validatePeriods(List<MealPeriod> input) {
        if (input == null || input.isEmpty() || input.size() > 8)
            throw new OrderValidationException("INVALID_MEAL_PERIODS", "Add between 1 and 8 meal periods.");
        List<MealPeriod> sorted = new ArrayList<>();
        Set<String> ids = new HashSet<>();
        for (MealPeriod p : input) {
            String name = p == null || p.name() == null ? "" : p.name().trim();
            if (name.isEmpty() || name.length() > 40)
                throw new OrderValidationException("INVALID_MEAL_PERIODS", "Give every meal period a name of up to 40 characters.");
            String id = p.id() == null || p.id().isBlank() ? name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "") : p.id().trim();
            if (!id.matches("[a-z0-9][a-z0-9-]{0,23}") || !ids.add(id))
                throw new OrderValidationException("INVALID_MEAL_PERIODS", "Each meal period needs a different name.");
            LocalTime start, end;
            try { start = LocalTime.parse(p.start()); end = LocalTime.parse(p.end()); }
            catch (Exception e) { throw new OrderValidationException("INVALID_MEAL_PERIODS", name + ": enter a valid start and end time."); }
            if (!end.isAfter(start) && !end.equals(start))
                throw new OrderValidationException("INVALID_MEAL_PERIODS", name + ": the end time must be after the start time.");
            if (!INTERVALS.contains(p.intervalMinutes()))
                throw new OrderValidationException("INVALID_MEAL_PERIODS", name + ": choose a slot interval of 15, 20, 30, 45, 60, 90 or 120 minutes.");
            sorted.add(new MealPeriod(id, name, start.toString(), end.toString(), p.intervalMinutes()));
        }
        sorted.sort(Comparator.comparing(p -> LocalTime.parse(p.start())));
        for (int i = 1; i < sorted.size(); i++)
            if (!LocalTime.parse(sorted.get(i).start()).isAfter(LocalTime.parse(sorted.get(i - 1).end())))
                throw new OrderValidationException("INVALID_MEAL_PERIODS", sorted.get(i - 1).name() + " and " + sorted.get(i).name() + " overlap.");
        if (slotTimes(sorted).size() > 60)
            throw new OrderValidationException("INVALID_MEAL_PERIODS", "Too many pickup slots. Use a longer interval.");
        return List.copyOf(sorted);
    }

    @Transactional
    public List<MealPeriod> updatePeriods(Long id, List<MealPeriod> input) {
        lockLocation(id);
        List<MealPeriod> periods = validatePeriods(input);
        if (!periods.stream().map(MealPeriod::id).collect(java.util.stream.Collectors.toSet())
                .equals(Set.of("breakfast", "lunch", "dinner")) || periods.size() != 3)
            throw new OrderValidationException("INVALID_MEAL_PERIODS", "Configure Breakfast, Lunch and Dinner only.");
        periods = periods.stream().map(p -> new MealPeriod(p.id(),
                DEFAULT_PERIODS.stream().filter(d -> d.id().equals(p.id())).findFirst().orElseThrow().name(),
                p.start(), p.end(), p.intervalMinutes())).toList();
        AppSetting setting = settings.findById(periodsKey(id)).orElseGet(AppSetting::new);
        setting.setKey(periodsKey(id));
        setting.setDescription("Location pre-order meal periods");
        try { setting.setValue(JSON.writeValueAsString(periods)); }
        catch (Exception e) { throw new IllegalStateException("Could not save meal periods", e); }
        settings.save(setting);
        return periods;
    }

    /** Serializes booking/capacity validation per food court, in the caller's transaction. */
    @Transactional
    public void reserve(Long id, LocalDateTime pickup, Long excludedOrderId) {
        lockLocation(id);
        Rules r = rules(id);
        if (!r.enabled()) throw new OrderValidationException("PREORDER_PAUSED", "Pre-orders are paused at this food court.");
        if (!validDate(r, pickup, BusinessTime.now(), periods(id)))
            throw new OrderValidationException("INVALID_PICKUP", "Choose an available future pickup date and slot.");
        if (orders.countPreOrderReservations(id, pickup, OrderStatus.CANCELLED, excludedOrderId == null ? 0L : excludedOrderId) >= r.capacity())
            throw new OrderValidationException("PICKUP_SLOT_FULL", "This pickup slot is full. Please choose another.");
    }
}
