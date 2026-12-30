package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.dto.bulkupload.BulkMenuCommitRequest;
import com.broandbro.qrapp.dto.bulkupload.BulkMenuRowDto;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.PricingService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.service.bulkupload.BulkMenuUploadService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Bro &amp; Bro approves every food court's menu, one item at a time. The operator, or our own admin there, sends each item's cost and expected profit. We approve
 * it, ask them to justify it, or reject it, and they answer here. An item reaches the menu only when it is approved.
 */
@RestController
@RequestMapping("/admin/menu/reviews")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class MenuPriceReviewController {
    private static final String SENDERS = "hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')", OPEN = "('WAITING', 'ASKED')", GONE = "('REPLACED', 'DELETED')";
    private static final int MAX_ROWS = 500;
    private final JdbcTemplate db;
    private final BulkMenuUploadService uploads;
    private final PricingService prices;
    private final UserService users;
    private final LocationAccessService access;
    private final ObjectMapper json;

    public MenuPriceReviewController(JdbcTemplate db, BulkMenuUploadService uploads, PricingService prices, UserService users, LocationAccessService access, ObjectMapper json) {
        this.db = db; this.uploads = uploads; this.prices = prices; this.users = users; this.access = access; this.json = json;
    }

    /** `note` is the operator's own reason, given with a new item or a change. */
    public record NewReview(Long locationId, String fileName, List<BulkMenuRowDto> rows, String note) {}
    public record Reply(Long locationId, String message, BigDecimal cost, BigDecimal profitPercent) {}
    public record Question(String message, BigDecimal cost, BigDecimal profitPercent) {}
    public record Approval(List<Approved> items) {}
    public record Chosen(Long locationId, List<Long> ids) {}
    /** `sellingPrice` is null when the price is worked out from the cost and profit. `sharePercent` is ours; left out, the item keeps the share it has. */
    public record Approved(Long id, BigDecimal sellingPrice, BigDecimal sharePercent) {}

    // ---- For the operator ----

    /** Sends items for approval. An older request for the same item is replaced. What is already approved with the same numbers is left out, which takes such a request back. */
    @PostMapping
    @PreAuthorize(SENDERS)
    @Transactional
    public Map<String, Object> create(@RequestBody NewReview request, Authentication auth) {
        requireLocation(request.locationId(), auth);
        List<BulkMenuRowDto> rows = request.rows();
        if (rows == null || rows.isEmpty() || rows.size() > MAX_ROWS) throw bad("Send between 1 and " + MAX_ROWS + " items at a time.");
        for (int i = 0; i < rows.size(); i++) rows.get(i).setRowNumber(i + 1);
        uploads.recheck(rows);
        if (rows.stream().anyMatch(BulkMenuRowDto::hasErrors))
            throw bad(rows.stream().filter(BulkMenuRowDto::hasErrors).findFirst().map(row -> row.getErrors().get(0)).map(error -> error.column() + ": " + error.message()).orElseThrow());
        var pricer = uploads.pricer(request.locationId());
        var changed = rows.stream().filter(row -> !pricer.onMenu(row).map(item -> approved(item, row, pricer.operator())).orElse(false)).toList();
        int takenBack = 0;
        for (BulkMenuRowDto row : rows) takenBack += replaceOpen(request.locationId(), row);
        if (changed.isEmpty() && takenBack > 0) return Map.of("items", 0, "alreadyApproved", rows.size());
        if (changed.isEmpty()) throw bad(rows.size() == 1 ? "This item is already approved with these numbers." : "Every item here is already approved with these numbers.");
        String note = text(request.note(), false), file = request.fileName() == null || request.fileName().isBlank() ? "Menu" : request.fileName().trim();
        Long id = db.queryForObject("INSERT INTO menu_price_review(location_id, file_name, created_by) VALUES (?, ?, ?) RETURNING id",
                Long.class, request.locationId(), file.substring(0, Math.min(200, file.length())), auth.getName());
        for (BulkMenuRowDto row : changed) {
            Long item = db.queryForObject("INSERT INTO menu_price_review_item(review_id, row_number, name, category, details, cost, profit_percent) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
                    Long.class, id, row.getRowNumber(), row.getName(), row.getCategoryName(), write(row), row.getCost(), row.getProfitPercent());
            if (note != null) say(item, true, note, row.getCost(), row.getProfitPercent(), auth);
        }
        return Map.of("id", id, "items", changed.size(), "alreadyApproved", rows.size() - changed.size());
    }

    private int replaceOpen(Long locationId, BulkMenuRowDto row) {
        return db.update("UPDATE menu_price_review_item i SET status = 'REPLACED', decided_at = now() FROM menu_price_review r WHERE r.id = i.review_id AND r.location_id = ? AND i.status IN " + OPEN
                + " AND lower(i.name) = lower(?) AND lower(i.category) = lower(?)", locationId, row.getName(), row.getCategoryName());
    }

    /** Everything still open, and what was decided in the last 60 days. */
    @GetMapping("/mine")
    @PreAuthorize(SENDERS)
    @Transactional(readOnly = true)
    public List<Map<String, Object>> mine(@RequestParam Long locationId, Authentication auth) {
        requireLocation(locationId, auth);
        var mine = items(locationId, "r.location_id = ? AND i.status NOT IN " + GONE + " AND (i.status IN " + OPEN + " OR i.decided_at > now() - interval '60 days')", locationId);
        for (var item : mine) {
            item.put("onMenu", item.get("priceNow") != null);
            List.of("priceNow", "sellingPrice", "gstRate", "sharePercent").forEach(item::remove); // Selling prices are ours alone.
        }
        return mine;
    }

    /** The operator's answer to our question. It may come with new numbers, and always goes back to us to decide. */
    @PostMapping("/items/{itemId}/reply")
    @PreAuthorize(SENDERS)
    @Transactional
    public void reply(@PathVariable long itemId, @RequestBody Reply request, Authentication auth) {
        requireLocation(request.locationId(), auth);
        var item = item(itemId, "r.location_id = " + request.locationId());
        if (!"ASKED".equals(item.get("status"))) throw conflict("Bro & Bro has already moved on with this item. Open it again to see where it is.");
        BigDecimal cost = cost(request.cost()), profit = profit(request.profitPercent());
        boolean accepts = same(cost, item.get("suggested_cost"), item.get("cost")) && same(profit, item.get("suggested_profit_percent"), item.get("profit_percent"))
                && (item.get("suggested_cost") != null || item.get("suggested_profit_percent") != null);
        String message = text(request.message(), !accepts);
        db.update("UPDATE menu_price_review_item SET status = 'WAITING', cost = ?, profit_percent = ?, suggested_cost = NULL, suggested_profit_percent = NULL WHERE id = ?", cost, profit, itemId);
        say(itemId, true, message, cost, profit, auth);
    }

    /** How many items need this person: for an operator, our questions; for a super admin, items to decide anywhere. */
    @GetMapping("/waiting")
    @PreAuthorize(SENDERS)
    @Transactional(readOnly = true)
    public Map<String, Object> waiting(@RequestParam(required = false) Long locationId, Authentication auth) {
        if (user(auth).getRole() == UserRole.SUPER_ADMIN) return Map.of("count", db.queryForObject("SELECT count(*) FROM menu_price_review_item WHERE status = 'WAITING'", Integer.class));
        requireLocation(locationId, auth);
        return Map.of("count", db.queryForObject("SELECT count(*) FROM menu_price_review_item i JOIN menu_price_review r ON r.id = i.review_id WHERE r.location_id = ? AND i.status = 'ASKED'", Integer.class, locationId));
    }

    // ---- For both sides ----

    /**
     * Deletes items for both sides. An approved item comes off the menu too, along with any newer request for it. Deleting a request that was never approved
     * leaves the menu as it is. Past orders and bills keep the item.
     */
    @PostMapping("/delete")
    @PreAuthorize(SENDERS)
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public Map<String, Object> delete(@RequestBody Chosen request, Authentication auth) {
        var gone = new LinkedHashSet<Long>();
        int offMenu = 0;
        var pricer = uploads.pricer(chosenLocation(request, auth));
        for (Long id : chosen(request)) {
            if (gone.contains(id)) continue; // It went with another request for the same item.
            var item = item(id, "r.location_id = " + request.locationId());
            if (GONE.contains("'" + item.get("status") + "'")) throw conflict("One of these items has already been deleted or sent again. Open the list again.");
            MenuItem dish = "APPROVED".equals(item.get("status")) ? pricer.onMenu(parse((String) item.get("details"))).filter(found -> !Boolean.TRUE.equals(found.getIsDeleted())).orElse(null) : null;
            if (dish == null) { gone.addAll(markDeleted("i.id = ?", null, auth, id)); continue; }
            if (dish.getCatalogProduct() != null) throw conflict(dish.getName() + " is an MRP product. Change it in Admin > MRP Product.");
            uploads.takeOffMenu(dish);
            offMenu++;
            gone.addAll(markDeleted("r.location_id = ? AND lower(i.name) = lower(?) AND lower(i.category) = lower(?)", dish.getId(), auth, request.locationId(), item.get("name"), item.get("category")));
        }
        return Map.of("ids", List.copyOf(gone), "offMenu", offMenu);
    }

    /** Undo, for the person who deleted them, within the hour. */
    @PostMapping("/restore")
    @PreAuthorize(SENDERS)
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public void restore(@RequestBody Chosen request, Authentication auth) {
        chosenLocation(request, auth);
        var dishes = new HashSet<Long>();
        for (Long id : chosen(request)) {
            var item = item(id, "r.location_id = " + request.locationId());
            int back = db.update("""
                UPDATE menu_price_review_item i SET status = deleted_from, deleted_from = NULL, deleted_at = NULL, deleted_by = NULL, deleted_menu_item_id = NULL
                WHERE i.id = ? AND i.status = 'DELETED' AND i.deleted_by = ? AND i.deleted_at > now() - interval '1 hour' AND NOT EXISTS (
                    SELECT 1 FROM menu_price_review_item newer JOIN menu_price_review r ON r.id = newer.review_id
                    WHERE r.location_id = ? AND newer.id > i.id AND newer.deleted_at IS NULL AND newer.review_id <> i.review_id AND newer.status IN ('WAITING', 'ASKED', 'APPROVED')
                      AND i.deleted_from IN ('WAITING', 'ASKED') AND lower(newer.name) = lower(i.name) AND lower(newer.category) = lower(i.category))
                """, id, auth.getName(), request.locationId());
            if (back == 0) throw conflict("This can't be undone any more. Send the item again instead.");
            if (item.get("deleted_menu_item_id") != null) dishes.add(((Number) item.get("deleted_menu_item_id")).longValue());
        }
        for (Long dish : dishes) uploads.putBackOnMenu(dish, request.locationId());
    }

    /** `where` picks rows that are still there. */
    private List<Long> markDeleted(String where, Long dish, Authentication auth, Object... values) {
        var all = new ArrayList<Object>(Arrays.asList(dish, auth.getName()));
        all.addAll(Arrays.asList(values));
        return db.queryForList("UPDATE menu_price_review_item i SET deleted_from = i.status, status = 'DELETED', deleted_at = now(), deleted_menu_item_id = ?::bigint, deleted_by = ? "
                + "FROM menu_price_review r WHERE r.id = i.review_id AND i.status NOT IN " + GONE + " AND " + where + " RETURNING i.id", Long.class, all.toArray());
    }
    private Long chosenLocation(Chosen request, Authentication auth) {
        if (request.locationId() == null) throw bad("Choose a food court.");
        requireLocation(request.locationId(), auth);
        return request.locationId();
    }
    /** In one order, so that two people choosing the same items can't block each other. */
    private static List<Long> chosen(Chosen request) {
        var ids = request.ids() == null ? List.<Long>of() : request.ids().stream().filter(Objects::nonNull).distinct().sorted().toList();
        if (ids.isEmpty() || ids.size() > MAX_ROWS) throw bad("Choose between 1 and " + MAX_ROWS + " items.");
        return ids;
    }

    // ---- For Bro & Bro ----

    @GetMapping
    @Transactional(readOnly = true)
    public List<Map<String, Object>> list() {
        return db.queryForList("""
            SELECT r.id, r.file_name AS "fileName", r.created_at AS "createdAt", r.location_id AS "locationId", l.name AS "locationName", count(*) AS "items",
                   count(*) FILTER (WHERE i.status = 'WAITING') AS "waiting", count(*) FILTER (WHERE i.status = 'ASKED') AS "asked",
                   count(*) FILTER (WHERE i.status = 'APPROVED') AS "approved", count(*) FILTER (WHERE i.status = 'REJECTED') AS "rejected"
            FROM menu_price_review r JOIN locations l ON l.id = r.location_id JOIN menu_price_review_item i ON i.review_id = r.id AND i.status NOT IN ('REPLACED', 'DELETED')
            GROUP BY r.id, l.name ORDER BY (count(*) FILTER (WHERE i.status = 'WAITING') > 0) DESC, (count(*) FILTER (WHERE i.status = 'ASKED') > 0) DESC, r.id DESC LIMIT 200
            """);
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    public Map<String, Object> read(@PathVariable long id) {
        var review = new LinkedHashMap<>(find(id, false));
        Long locationId = ((Number) review.get("locationId")).longValue();
        review.put("items", items(locationId, "i.review_id = ? AND i.status NOT IN " + GONE, id));
        review.put("terms", ItemPricingController.pricing(db, locationId).get("terms"));
        return review;
    }

    /** Asks the operator to justify an item, with other numbers if we have them in mind. */
    @PostMapping("/{id}/items/{itemId}/ask")
    @Transactional
    public void ask(@PathVariable long id, @PathVariable long itemId, @RequestBody Question request, Authentication auth) {
        var item = open(id, itemId);
        BigDecimal cost = request.cost() == null ? null : cost(request.cost()), profit = request.profitPercent() == null ? null : profit(request.profitPercent());
        if (same(cost, null, item.get("cost"))) cost = null;
        if (same(profit, null, item.get("profit_percent"))) profit = null;
        String message = text(request.message(), true);
        db.update("UPDATE menu_price_review_item SET status = 'ASKED', suggested_cost = ?, suggested_profit_percent = ? WHERE id = ?", cost, profit, itemId);
        say(itemId, false, message, cost, profit, auth);
    }

    @PostMapping("/{id}/items/{itemId}/reject")
    @Transactional
    public void reject(@PathVariable long id, @PathVariable long itemId, @RequestBody Question request, Authentication auth) {
        open(id, itemId);
        String message = text(request.message(), true);
        decide(itemId, "REJECTED", null, auth);
        say(itemId, false, message, null, null, auth);
    }

    /** Puts items on the menu at the operator's own cost and profit, which is what they will be paid for each one sold. */
    @PostMapping("/{id}/approve")
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public Map<String, Object> approve(@PathVariable long id, @RequestBody Approval request, Authentication auth) {
        var review = find(id, true);
        if (request.items() == null || request.items().isEmpty()) throw bad("Choose at least one item.");
        var rows = new ArrayList<BulkMenuRowDto>();
        var chosen = new HashMap<Integer, BigDecimal>();
        var shares = new HashMap<Integer, BigDecimal>();
        Long locationId = ((Number) review.get("locationId")).longValue();
        var pricer = uploads.pricer(locationId);
        for (Approved one : request.items()) {
            if (one.id() == null) throw bad("Choose at least one item.");
            var item = open(id, one.id());
            BulkMenuRowDto row = parse((String) item.get("details"));
            row.setRowNumber(((Number) item.get("row_number")).intValue());
            row.setCost((BigDecimal) item.get("cost"));
            row.setProfitPercent((BigDecimal) item.get("profit_percent"));
            BigDecimal price = one.sellingPrice() == null ? null : amount(one.sellingPrice(), "0.01", "1000000", "Enter a selling price above ₹0.");
            if (price != null) chosen.put(row.getRowNumber(), price);
            if (one.sharePercent() != null) shares.put(row.getRowNumber(), amount(one.sharePercent(), "0", String.valueOf(ItemPricingController.MAX_SHARE), "Enter a Bro & Bro share from 0 to " + ItemPricingController.MAX_SHARE + "%."));
            rows.add(row);
            decide(one.id(), "APPROVED", price, auth);
            db.update("UPDATE menu_price_review_item SET share_percent = ? WHERE id = ?",
                    one.sharePercent() != null ? pricer.share(shares.get(row.getRowNumber())) : pricer.onMenu(row).map(MenuItem::getBroSharePercent).orElse(null), one.id());
        }
        var commit = new BulkMenuCommitRequest();
        commit.setUploadMode("UPSERT");
        commit.setLocationId(locationId);
        commit.setRows(rows);
        // All or nothing: an item must never show as approved without being on the menu.
        if (uploads.commit(commit, chosen, shares).getSkippedCount() > 0) throw conflict("One of these items couldn't be put on the menu. Nothing was approved.");
        return Map.of("approved", rows.size());
    }

    // ---- Helpers ----

    private List<Map<String, Object>> items(Long locationId, String where, Object value) {
        var items = db.queryForList("""
            SELECT i.id, i.review_id AS "reviewId", i.name, i.category, i.details, i.status, i.cost, i.profit_percent AS "profitPercent", i.suggested_cost AS "suggestedCost",
                   i.suggested_profit_percent AS "suggestedProfitPercent", i.selling_price AS "sellingPrice", i.share_percent AS "sharePercent", r.created_at AS "createdAt", i.decided_at AS "decidedAt"
            FROM menu_price_review_item i JOIN menu_price_review r ON r.id = i.review_id WHERE
            """ + where + " ORDER BY i.review_id DESC, i.row_number LIMIT 1000", value);
        var said = db.queryForList("""
            SELECT m.item_id AS "itemId", m.from_operator AS "fromOperator", m.body, m.cost, m.profit_percent AS "profitPercent", m.created_at AS "at"
            FROM menu_price_message m JOIN menu_price_review_item i ON i.id = m.item_id JOIN menu_price_review r ON r.id = i.review_id WHERE
            """ + where + " ORDER BY m.id", value).stream().collect(Collectors.groupingBy(message -> message.get("itemId")));
        var pricer = uploads.pricer(locationId);
        var onMenu = new HashMap<Object, MenuItem>();
        for (var item : items) {
            BulkMenuRowDto row = parse((String) item.remove("details"));
            MenuItem now = pricer.onMenu(row).filter(found -> !Boolean.TRUE.equals(found.getIsDeleted())).orElse(null);
            onMenu.put(item.get("id"), now);
            item.put("description", row.getDescription());
            item.put("isVeg", row.getIsVeg());
            item.put("gstRate", pricer.gstRate(now == null ? null : now.getId()));
            item.put("messages", said.getOrDefault(item.get("id"), List.of()));
        }
        var priceNow = prices.getCurrentSellingPrices(onMenu.values().stream().filter(Objects::nonNull).map(MenuItem::getId).distinct().toList());
        for (var item : items) {
            MenuItem now = onMenu.get(item.get("id"));
            item.put("priceNow", now == null ? null : priceNow.get(now.getId()));
            // Until it is decided, the share is the one the dish has on the menu.
            if (OPEN.contains("'" + item.get("status") + "'")) item.put("sharePercent", now == null ? null : now.getBroSharePercent());
            item.put("costNow", now == null ? null : now.getEstimatedCost());
            item.put("profitNow", now == null ? null : now.getTargetProfitPercent());
        }
        return items;
    }

    /** At a food court of our own nobody is paid out, so the same numbers are enough. */
    private static boolean approved(MenuItem item, BulkMenuRowDto row, boolean runByOperator) {
        return !Boolean.TRUE.equals(item.getIsDeleted()) && (!runByOperator || item.getOperatorCredit() != null)
                && same(row.getCost(), null, item.getEstimatedCost()) && same(row.getProfitPercent(), null, item.getTargetProfitPercent());
    }
    /** Is `value` the first of these two that is set? */
    private static boolean same(BigDecimal value, Object first, Object otherwise) {
        BigDecimal other = (BigDecimal) (first != null ? first : otherwise);
        return value != null && other != null && value.compareTo(other) == 0;
    }
    private void say(long itemId, boolean fromOperator, String body, BigDecimal cost, BigDecimal profit, Authentication auth) {
        db.update("INSERT INTO menu_price_message(item_id, from_operator, body, cost, profit_percent, created_by) VALUES (?, ?, ?, ?, ?, ?)", itemId, fromOperator, body, cost, profit, auth.getName());
    }
    private void decide(long itemId, String status, BigDecimal price, Authentication auth) {
        db.update("UPDATE menu_price_review_item SET status = ?, selling_price = ?, decided_at = now(), decided_by = ? WHERE id = ?", status, price, auth.getName(), itemId);
    }
    private Map<String, Object> open(long reviewId, long itemId) {
        var item = item(itemId, "r.id = " + reviewId);
        if (!List.of("WAITING", "ASKED").contains((String) item.get("status"))) throw conflict("This item has already been decided or sent again. Open the list again.");
        return item;
    }
    /** Locked, so that a reply and a decision can't cross. */
    private Map<String, Object> item(long itemId, String where) {
        return db.queryForList("SELECT i.* FROM menu_price_review_item i JOIN menu_price_review r ON r.id = i.review_id WHERE i.id = ? AND " + where + " FOR UPDATE OF i", itemId)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This item wasn't found."));
    }
    private Map<String, Object> find(long id, boolean lock) {
        return db.queryForList("""
            SELECT r.id, r.file_name AS "fileName", r.created_at AS "createdAt", r.location_id AS "locationId", l.name AS "locationName"
            FROM menu_price_review r JOIN locations l ON l.id = r.location_id WHERE r.id = ?
            """ + (lock ? " FOR UPDATE OF r" : ""), id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This menu wasn't found."));
    }
    private User user(Authentication auth) { return users.findByPhone(auth.getName()).orElseThrow(); }
    private void requireLocation(Long locationId, Authentication auth) { access.requireLocationAccess(user(auth), locationId); }
    private static String text(String value, boolean needed) {
        String clean = value == null || value.isBlank() ? null : value.trim();
        if (clean == null && needed) throw bad("Write a short reason.");
        if (clean != null && clean.length() > 1000) throw bad("Keep it under 1,000 letters.");
        return clean;
    }
    private static BigDecimal cost(BigDecimal value) { return amount(value, "0.01", "100000", "Enter a cost between ₹0.01 and ₹1,00,000."); }
    private static BigDecimal profit(BigDecimal value) { return amount(value, "0", "1000", "Enter a profit from 0 to 1000%."); }
    private static BigDecimal amount(BigDecimal value, String min, String max, String message) {
        if (value == null || value.compareTo(new BigDecimal(min)) < 0 || value.compareTo(new BigDecimal(max)) > 0) throw bad(message);
        return value.setScale(2, RoundingMode.HALF_UP);
    }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
    private String write(BulkMenuRowDto row) {
        try { return json.writeValueAsString(row); } catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }
    private BulkMenuRowDto parse(String text) {
        try { return json.readValue(text, BulkMenuRowDto.class); } catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }
}
