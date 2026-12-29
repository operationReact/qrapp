package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.dto.bulkupload.BulkMenuCommitRequest;
import com.broandbro.qrapp.dto.bulkupload.BulkMenuRowDto;
import com.broandbro.qrapp.dto.bulkupload.BulkMenuUploadSummary;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.OperatorEmailService;
import com.broandbro.qrapp.service.PricingService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.service.bulkupload.BulkMenuUploadService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import software.amazon.awssdk.services.sesv2.model.SesV2Exception;

/**
 * Bro &amp; Bro checks an operator's uploaded menu: suggests a cost or profit for any dish, emails those changes to the
 * operator, and puts the menu live. An operator can send a menu and see how far it has got, but never sees the prices here.
 */
@RestController
@RequestMapping("/admin/menu/reviews")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class MenuPriceReviewController {
    private static final String SENDERS = "hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')";
    private static final int MAX_ROWS = 500;
    private final JdbcTemplate db;
    private final BulkMenuUploadService uploads;
    private final PricingService prices;
    private final OperatorEmailService email;
    private final UserService users;
    private final LocationAccessService access;
    private final ObjectMapper json;

    public MenuPriceReviewController(JdbcTemplate db, BulkMenuUploadService uploads, PricingService prices, OperatorEmailService email,
                                     UserService users, LocationAccessService access, ObjectMapper json) {
        this.db = db; this.uploads = uploads; this.prices = prices; this.email = email;
        this.users = users; this.access = access; this.json = json;
    }

    public record NewReview(Long locationId, String fileName, List<BulkMenuRowDto> rows) {}
    public record Suggestion(BigDecimal cost, BigDecimal profitPercent, BigDecimal sellingPrice, String note) {}
    public record SendRequest(String recipient) {}

    // ---- For whoever uploads the menu ----

    @PostMapping
    @PreAuthorize(SENDERS)
    @Transactional
    public Map<String, Object> create(@RequestBody NewReview request, Authentication auth) {
        requireLocation(request.locationId(), auth);
        List<BulkMenuRowDto> rows = request.rows();
        if (rows == null || rows.isEmpty() || rows.size() > MAX_ROWS) throw bad("Send between 1 and " + MAX_ROWS + " items at a time.");
        for (int i = 0; i < rows.size(); i++) {
            rows.get(i).setRowNumber(i + 1);
            rows.get(i).setMenuItemId(null); // A file is matched by name and category.
            rows.get(i).setShowWhenLive(null);
        }
        uploads.recheck(rows);
        if (rows.stream().anyMatch(BulkMenuRowDto::hasErrors)) throw bad("Some items need fixing. Upload the sheet again.");
        String file = request.fileName() == null || request.fileName().isBlank() ? "Menu" : request.fileName().trim();
        Long id = db.queryForObject("INSERT INTO menu_price_review(location_id, file_name, created_by) VALUES (?, ?, ?) RETURNING id",
                Long.class, request.locationId(), file.substring(0, Math.min(200, file.length())), auth.getName());
        for (BulkMenuRowDto row : rows)
            db.update("INSERT INTO menu_price_review_item(review_id, row_number, name, category, details, cost, profit_percent) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    id, row.getRowNumber(), row.getName(), row.getCategoryName(), write(row), row.getCost(), row.getProfitPercent());
        return Map.of("id", id, "items", rows.size());
    }

    /** The last few menus sent from one location, and how far each has got. No prices. */
    @GetMapping("/sent")
    @PreAuthorize(SENDERS)
    @Transactional(readOnly = true)
    public List<Map<String, Object>> sent(@RequestParam Long locationId, Authentication auth) {
        requireLocation(locationId, auth);
        return db.queryForList("""
            SELECT r.id, r.file_name AS "fileName", r.status, r.created_at AS "createdAt", r.sent_at AS "sentAt",
                   (SELECT count(*) FROM menu_price_review_item i WHERE i.review_id = r.id) AS "items"
            FROM menu_price_review r WHERE r.location_id = ? ORDER BY r.id DESC LIMIT 3
            """, locationId);
    }

    // ---- For Bro & Bro ----

    private static final String CHANGED = """
        ((i.suggested_cost IS NOT NULL AND i.suggested_cost <> i.cost)
          OR (i.suggested_profit_percent IS NOT NULL AND i.suggested_profit_percent <> i.profit_percent) OR i.note IS NOT NULL)""";

    @GetMapping
    @Transactional(readOnly = true)
    public List<Map<String, Object>> list() {
        return db.queryForList("""
            SELECT r.id, r.file_name AS "fileName", r.status, r.created_at AS "createdAt", r.sent_at AS "sentAt", r.finished_at AS "finishedAt",
                   r.location_id AS "locationId", l.name AS "locationName", count(i.id) AS "items", count(i.id) FILTER (WHERE %s) AS "changes"
            FROM menu_price_review r JOIN locations l ON l.id = r.location_id JOIN menu_price_review_item i ON i.review_id = r.id
            GROUP BY r.id, l.name ORDER BY CASE r.status WHEN 'WAITING' THEN 0 WHEN 'SENT' THEN 1 ELSE 2 END, r.id DESC LIMIT 200
            """.formatted(CHANGED));
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    public Map<String, Object> read(@PathVariable long id) {
        var review = new LinkedHashMap<>(find(id, false));
        Long locationId = ((Number) review.get("locationId")).longValue();
        var pricer = uploads.pricer(locationId);
        var items = db.queryForList("""
            SELECT i.id, i.name, i.category, i.details, i.cost, i.profit_percent AS "profitPercent", i.suggested_cost AS "suggestedCost",
                   i.suggested_profit_percent AS "suggestedProfitPercent", i.selling_price AS "sellingPrice", i.note
            FROM menu_price_review_item i WHERE i.review_id = ? ORDER BY i.row_number
            """, id);
        var onMenu = new HashMap<Object, Long>();
        for (var item : items) {
            BulkMenuRowDto row = parse((String) item.remove("details"));
            item.put("description", row.getDescription());
            Long itemId = pricer.onMenu(row).map(MenuItem::getId).orElse(null);
            onMenu.put(item.get("id"), itemId);
            item.put("gstRate", pricer.gstRate(itemId));
        }
        var now = prices.getCurrentSellingPrices(onMenu.values().stream().filter(Objects::nonNull).distinct().toList());
        for (var item : items) {
            Long itemId = onMenu.get(item.get("id"));
            item.put("priceNow", itemId == null ? null : now.get(itemId));
        }
        review.put("items", items);
        review.put("terms", ItemPricingController.pricing(db, locationId).get("terms"));
        review.put("email", suggestedRecipient(locationId));
        return review;
    }

    @PutMapping("/{id}/items/{itemId}")
    @Transactional
    public void suggest(@PathVariable long id, @PathVariable long itemId, @RequestBody Suggestion s) {
        requireOpen(find(id, true));
        BigDecimal cost = amount(s.cost(), "100000", "Enter a cost between ₹0.01 and ₹1,00,000."), profit = amount(s.profitPercent(), "1000", "Enter a profit from 0 to 1000%."),
                price = amount(s.sellingPrice(), "1000000", "Enter a selling price above ₹0.");
        if (cost != null && cost.signum() == 0) throw bad("Enter a cost between ₹0.01 and ₹1,00,000.");
        if (price != null && price.signum() == 0) throw bad("Enter a selling price above ₹0.");
        String note = s.note() == null || s.note().isBlank() ? null : s.note().trim();
        if (note != null && note.length() > 500) throw bad("Keep the note under 500 letters.");
        int saved = db.update("""
            UPDATE menu_price_review_item SET suggested_cost = nullif(CAST(? AS NUMERIC), cost), suggested_profit_percent = nullif(CAST(? AS NUMERIC), profit_percent),
                   selling_price = ?, note = ? WHERE id = ? AND review_id = ?
            """, cost, profit, price, note, itemId, id);
        if (saved != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That item isn't in this menu.");
    }

    /** Emails only the dishes that need a change, in cost and profit. Selling prices and our charges stay with us. */
    @PostMapping("/{id}/email")
    @Transactional
    public ResponseEntity<Map<String, Object>> send(@PathVariable long id, @RequestBody SendRequest request) {
        var review = find(id, true);
        requireOpen(review);
        String to = request.recipient() == null ? "" : request.recipient().trim();
        if (to.length() > 254 || !to.matches("[^\\s@,;<>]+@[^\\s@,;<>]+\\.[^\\s@,;<>]+")) throw bad("Enter one email address.");
        if (!email.enabled()) return failed("Email is switched off in this environment.");
        if (Boolean.TRUE.equals(db.queryForObject("SELECT coalesce(sent_at > now() - interval '60 seconds', false) FROM menu_price_review WHERE id = ?", Boolean.class, id)))
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of("message", "This was emailed less than a minute ago. Wait a moment before sending it again."));
        List<OperatorEmailService.PriceChange> changes = db.query("SELECT i.* FROM menu_price_review_item i WHERE i.review_id = ? AND " + CHANGED + " ORDER BY i.row_number",
                (row, n) -> {
                    BigDecimal cost = row.getBigDecimal("cost"), profit = row.getBigDecimal("profit_percent");
                    BigDecimal newCost = row.getBigDecimal("suggested_cost"), newProfit = row.getBigDecimal("suggested_profit_percent");
                    return new OperatorEmailService.PriceChange(row.getString("name"), cost, profit, newCost == null ? cost : newCost, newProfit == null ? profit : newProfit, row.getString("note"));
                }, id);
        if (changes.isEmpty()) throw bad("There are no changes to email yet.");
        Integer items = db.queryForObject("SELECT count(*) FROM menu_price_review_item WHERE review_id = ?", Integer.class, id);
        try {
            email.sendMenuReview(new OperatorEmailService.MenuReviewMail(to, contact(((Number) review.get("locationId")).longValue()), (String) review.get("locationName"), items, changes));
        } catch (OperatorEmailService.NotConfigured ex) {
            return failed("Email isn't set up yet, so nothing was sent.");
        } catch (SesV2Exception | OperatorEmailService.ProviderRejected ex) {
            return failed("The email service refused this. Check the address and try again.");
        } catch (RuntimeException ex) {
            return failed("We couldn't confirm that the email went. Check with the operator before sending it again.");
        }
        db.update("UPDATE menu_price_review SET status = 'SENT', sent_at = now(), sent_to = ? WHERE id = ?", to, id);
        return ResponseEntity.ok(Map.of("status", "SENT", "changes", changes.size()));
    }

    /** Puts the menu live with the suggested numbers where there are any, and the operator's own everywhere else. */
    @PostMapping("/{id}/live")
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public BulkMenuUploadSummary putLive(@PathVariable long id, Authentication auth) {
        var review = find(id, true);
        requireOpen(review);
        var rows = new ArrayList<BulkMenuRowDto>();
        var chosen = new HashMap<Integer, BigDecimal>();
        db.query("SELECT * FROM menu_price_review_item WHERE review_id = ? ORDER BY row_number", found -> {
            BulkMenuRowDto row = parse(found.getString("details"));
            BigDecimal cost = found.getBigDecimal("suggested_cost"), profit = found.getBigDecimal("suggested_profit_percent"), price = found.getBigDecimal("selling_price");
            row.setRowNumber(found.getInt("row_number"));
            row.setCost(cost == null ? found.getBigDecimal("cost") : cost);
            row.setProfitPercent(profit == null ? found.getBigDecimal("profit_percent") : profit);
            if (price != null) chosen.put(row.getRowNumber(), price);
            rows.add(row);
        }, id);
        var request = new BulkMenuCommitRequest();
        request.setUploadMode("UPSERT");
        request.setLocationId(((Number) review.get("locationId")).longValue());
        request.setRows(rows);
        BulkMenuUploadSummary summary = uploads.commit(request, chosen);
        finish(id, "LIVE", auth);
        return summary;
    }

    @PostMapping("/{id}/close")
    @Transactional
    public void close(@PathVariable long id, Authentication auth) {
        requireOpen(find(id, true));
        finish(id, "CLOSED", auth);
    }

    // ---- Helpers ----

    private void finish(long id, String status, Authentication auth) {
        db.update("UPDATE menu_price_review SET status = ?, finished_at = now(), finished_by = ? WHERE id = ?", status, auth.getName(), id);
    }
    private Map<String, Object> find(long id, boolean lock) {
        return db.queryForList("""
            SELECT r.id, r.file_name AS "fileName", r.status, r.created_at AS "createdAt", r.sent_at AS "sentAt", r.sent_to AS "sentTo",
                   r.finished_at AS "finishedAt", r.location_id AS "locationId", l.name AS "locationName"
            FROM menu_price_review r JOIN locations l ON l.id = r.location_id WHERE r.id = ?
            """ + (lock ? " FOR UPDATE OF r" : ""), id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This menu review wasn't found."));
    }
    private static void requireOpen(Map<String, Object> review) {
        if (!List.of("WAITING", "SENT").contains((String) review.get("status")))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This menu review is already finished.");
    }
    /** The operator who runs the location now, or whoever we last wrote to about this location's menu. */
    private String suggestedRecipient(Long locationId) {
        return db.queryForList("""
            SELECT email FROM (
              SELECT o.email, 0 AS place, o.id FROM operator_onboarding o WHERE o.location_id = ? AND o.status <> 'REVOKED' AND o.operator_id =
                (SELECT m.operator_id FROM location_operating_model_revision m WHERE m.location_id = o.location_id ORDER BY m.id DESC LIMIT 1)
              UNION ALL SELECT r.sent_to, 1, r.id FROM menu_price_review r WHERE r.location_id = ? AND r.sent_to IS NOT NULL
            ) found ORDER BY place, id DESC LIMIT 1
            """, String.class, locationId, locationId).stream().findFirst().orElse(null);
    }
    private String contact(Long locationId) {
        return db.queryForList("""
            SELECT o.contact_name FROM location_operating_model_revision m JOIN food_court_operator o ON o.id = m.operator_id
            WHERE m.id = (SELECT max(id) FROM location_operating_model_revision WHERE location_id = ?) AND o.contact_name IS NOT NULL
            """, String.class, locationId).stream().findFirst().orElse(null);
    }
    private void requireLocation(Long locationId, Authentication auth) {
        access.requireLocationAccess(users.findByPhone(auth.getName()).orElseThrow(), locationId);
    }
    private static BigDecimal amount(BigDecimal value, String max, String message) {
        if (value == null) return null;
        if (value.signum() < 0 || value.compareTo(new BigDecimal(max)) > 0) throw bad(message);
        return value.setScale(2, RoundingMode.HALF_UP);
    }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseEntity<Map<String, Object>> failed(String message) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("message", message));
    }
    private String write(BulkMenuRowDto row) {
        try { return json.writeValueAsString(row); } catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }
    private BulkMenuRowDto parse(String text) {
        try { return json.readValue(text, BulkMenuRowDto.class); } catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }
}
