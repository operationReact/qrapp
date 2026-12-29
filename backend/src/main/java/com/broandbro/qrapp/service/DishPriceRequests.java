package com.broandbro.qrapp.service;

import com.broandbro.qrapp.controller.ItemPricingController;
import com.broandbro.qrapp.dto.bulkupload.BulkMenuRowDto;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Only a super admin sees and sets selling prices. Everyone else deals in what a dish costs to make, the profit on it and
 * what they receive; a change to either number waits in the Menu Price Review until a super admin puts it on the menu.
 */
@Service
public class DishPriceRequests {
    /** The name these changes have in the list of reviews, next to uploaded files. */
    public static final String FILE = "Dish changes";
    private static final BigDecimal MAX_COST = BigDecimal.valueOf(100_000), MAX_PROFIT = BigDecimal.valueOf(1000);
    private final JdbcTemplate db;
    private final ObjectMapper json;

    public DishPriceRequests(JdbcTemplate db, ObjectMapper json) { this.db = db; this.json = json; }

    public static boolean decidesPrices(User user) { return user.getRole() == UserRole.SUPER_ADMIN; }

    private static final String DISHES = """
        SELECT m.id, m.estimated_cost AS cost, m.target_profit_percent AS target,
               CASE WHEN t.active AND t.gst_rate > 0 THEN t.gst_rate END AS gst, p.selling_price AS price, w.cost AS "waitingCost", w.profit_percent AS "waitingProfit"
        FROM menu_item m LEFT JOIN tax_profile t ON t.id = m.tax_profile_id
        LEFT JOIN LATERAL (SELECT h.selling_price FROM menu_item_selling_price_history h WHERE h.menu_item_id = m.id AND h.effective_from <= now()
            AND (h.effective_to IS NULL OR h.effective_to > now()) ORDER BY h.effective_from DESC, h.id DESC LIMIT 1) p ON true
        LEFT JOIN LATERAL (SELECT i.cost, i.profit_percent FROM menu_price_review_item i JOIN menu_price_review r ON r.id = i.review_id
            WHERE i.menu_item_id = m.id AND r.status IN ('WAITING', 'SENT') ORDER BY i.id DESC LIMIT 1) w ON true
        WHERE m.location_id = ? AND NOT m.is_deleted
        """;

    /** Every dish at one location as its operator sees it: no selling price, and none of the charges it could be worked out from. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> dishes(Long locationId) {
        return seen(locationId, db.queryForList(DISHES + " ORDER BY m.id", locationId));
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> seen(Long locationId, List<Map<String, Object>> rows) {
        var found = (Map<String, Object>) ItemPricingController.pricing(db, locationId).get("terms");
        var terms = ItemPrice.Terms.from(found);
        var dishes = new ArrayList<Map<String, Object>>();
        for (var row : rows) {
            BigDecimal cost = (BigDecimal) row.get("cost"), profit = (BigDecimal) row.get("target"), price = (BigDecimal) row.get("price"), receives = null;
            BigDecimal gst = row.get("gst") == null ? (BigDecimal) found.get("defaultGstRate") : (BigDecimal) row.get("gst");
            if (price != null && price.signum() > 0) {
                receives = BigDecimal.valueOf(ItemPrice.left(price.doubleValue(), gst.doubleValue(), terms)).setScale(2, RoundingMode.HALF_UP);
                // A price set by hand gives a different profit from the one asked for, so the real one is shown, as in the price editor.
                if (cost != null && cost.signum() > 0) {
                    BigDecimal worked = profit == null ? null : ItemPrice.selling(cost, profit, gst, terms);
                    if (worked == null || worked.compareTo(price) != 0) profit = receives.subtract(cost).multiply(BigDecimal.valueOf(100)).divide(cost, 0, RoundingMode.HALF_UP);
                }
            }
            var dish = new LinkedHashMap<String, Object>();
            dish.put("id", row.get("id"));
            dish.put("cost", cost);
            dish.put("profitPercent", profit);
            dish.put("receives", receives);
            dish.put("waitingCost", row.get("waitingCost"));
            dish.put("waitingProfitPercent", row.get("waitingProfit"));
            dishes.add(dish);
        }
        return dishes;
    }

    /** Refused before anything is saved, so that a dish never ends up without the numbers its price needs. */
    public static void check(BigDecimal cost, BigDecimal profitPercent) {
        if (cost == null || cost.signum() <= 0 || cost.compareTo(MAX_COST) > 0) throw bad("Enter what it costs to make, more than ₹0 and up to ₹1,00,000.");
        if (profitPercent == null || profitPercent.signum() < 0 || profitPercent.compareTo(MAX_PROFIT) > 0) throw bad("Enter the profit you expect, from 0 to 1000%.");
    }

    /**
     * Asks Bro &amp; Bro to price one dish from these numbers. The menu stays as it is until they answer.
     *
     * @param profitPercent null keeps the profit the dish has now
     * @param showWhenLive  a new dish, shown to customers as soon as it has its price
     * @return whether the dish now waits for a price
     */
    @Transactional
    public boolean ask(Long locationId, Long itemId, String name, String category, BigDecimal cost, BigDecimal profitPercent, boolean showWhenLive, String who) {
        db.queryForList("SELECT id FROM locations WHERE id = ? FOR UPDATE", locationId); // Two changes at once share one review.
        var dish = seen(locationId, db.queryForList(DISHES + " AND m.id = ?", locationId, itemId)).stream().findFirst().orElseThrow(() -> bad("This dish isn't on the menu any more."));
        BigDecimal now = (BigDecimal) dish.get("profitPercent"), asked = (BigDecimal) dish.get("waitingProfitPercent");
        BigDecimal profit = profitPercent != null ? profitPercent : asked != null ? asked : now == null ? null : now.max(BigDecimal.ZERO);
        check(cost, profit);
        // A new dish keeps its wish to be shown when its numbers change again before it has a price.
        boolean show = showWhenLive || Boolean.TRUE.equals(db.queryForObject("""
            SELECT bool_or((i.details::json ->> 'showWhenLive')::boolean) FROM menu_price_review_item i JOIN menu_price_review r ON r.id = i.review_id
            WHERE i.menu_item_id = ? AND r.status IN ('WAITING', 'SENT')
            """, Boolean.class, itemId));
        db.update("""
            DELETE FROM menu_price_review_item i USING menu_price_review r WHERE r.id = i.review_id AND i.menu_item_id = ? AND r.status IN ('WAITING', 'SENT') AND r.file_name = ?
            """, itemId, FILE);
        boolean same = dish.get("receives") != null && dish.get("cost") != null && now != null && cost.compareTo((BigDecimal) dish.get("cost")) == 0 && profit.compareTo(now) == 0;
        if (!same) add(locationId, itemId, name, category, cost, profit, show, who);
        // A review whose last dish was taken back has nothing left to decide.
        db.update("DELETE FROM menu_price_review r WHERE r.location_id = ? AND r.status IN ('WAITING', 'SENT') AND r.file_name = ? AND NOT EXISTS (SELECT 1 FROM menu_price_review_item i WHERE i.review_id = r.id)", locationId, FILE);
        return !same;
    }

    private void add(Long locationId, Long itemId, String name, String category, BigDecimal cost, BigDecimal profit, boolean showWhenLive, String who) {
        Long review = db.queryForList("SELECT id FROM menu_price_review WHERE location_id = ? AND status = 'WAITING' AND file_name = ? ORDER BY id DESC LIMIT 1 FOR UPDATE", Long.class, locationId, FILE)
                .stream().findFirst().orElseGet(() -> db.queryForObject("INSERT INTO menu_price_review(location_id, file_name, created_by) VALUES (?, ?, ?) RETURNING id", Long.class, locationId, FILE, who));
        var row = new BulkMenuRowDto();
        row.setMenuItemId(itemId);
        row.setName(name);
        row.setCategoryName(category == null || category.isBlank() ? "No category" : category);
        row.setCost(cost);
        row.setProfitPercent(profit);
        row.setShowWhenLive(showWhenLive);
        String details;
        try { details = json.writeValueAsString(row); } catch (JsonProcessingException e) { throw new IllegalStateException(e); }
        db.update("""
            INSERT INTO menu_price_review_item(review_id, row_number, name, category, details, cost, profit_percent, menu_item_id)
            SELECT ?, coalesce(max(row_number), 0) + 1, ?, ?, ?, ?, ?, ? FROM menu_price_review_item WHERE review_id = ?
            """, review, row.getName(), row.getCategoryName(), details, cost, profit, itemId, review);
    }

    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
}
