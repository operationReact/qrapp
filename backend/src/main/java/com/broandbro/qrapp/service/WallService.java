package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.repository.UserRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Wall of Happiness: posts made of a party's photos, who loved them, and the parties they bring. */
@Service
public class WallService {
    static final String REWARD = "wall_reward_amount";
    private static final int PAGE = 10;
    private final JdbcTemplate db;
    private final UserRepository users;
    private final WalletService wallet;

    public WallService(JdbcTemplate db, UserRepository users, WalletService wallet) {
        this.db = db; this.users = users; this.wallet = wallet;
    }

    // The same photos the old gallery showed: published, agreed to, from a completed party or added by the team,
    // at this location or everywhere, and not from someone the viewer blocked.
    private static final String VISIBLE = """
        WITH visible AS (
          SELECT p.id, p.image_url, p.thumbnail_url, p.caption, p.description, p.published_at, p.display_order, p.source_type,
                 p.customer_id, p.submission_id, p.party_order_id, p.location_id, p.is_global,
                 coalesce(nullif(o.event_type, ''), p.event_label) AS event_type,
                 coalesce((SELECT min(a.id) FROM hall_of_happiness_photos a WHERE a.submission_id = p.submission_id), p.joins_photo_id, p.id) AS post_id
          FROM hall_of_happiness_photos p LEFT JOIN party_orders o ON o.id = p.party_order_id
          WHERE p.status = 'PUBLISHED' AND p.consent_status = 'GRANTED' AND (o.id IS NULL OR o.status = 'COMPLETED')
            AND (p.is_global OR p.location_id = CAST(? AS BIGINT) OR CAST(? AS BOOLEAN))
            AND NOT EXISTS (SELECT 1 FROM hall_of_happiness_blocks b WHERE b.user_id = CAST(? AS BIGINT) AND b.blocked_user_id = p.customer_id)
        )
        """;

    public Map<String, Object> feed(Long locationId, String type, int page, String phone) {
        Long viewer = viewer(phone);
        String wanted = type == null || type.isBlank() ? null : type.trim();
        int skip = Math.max(0, Math.min(page, 500)) * PAGE;
        List<Long> ids = db.queryForList(VISIBLE + """
            SELECT post_id FROM visible WHERE CAST(? AS TEXT) IS NULL OR event_type = ?
            GROUP BY post_id ORDER BY min(display_order), max(published_at) DESC NULLS LAST, post_id DESC LIMIT ? OFFSET ?
            """, Long.class, locationId, false, viewer, wanted, wanted, PAGE + 1, skip);
        boolean more = ids.size() > PAGE;
        var posts = posts(more ? ids.subList(0, PAGE) : ids, locationId, false, viewer);
        List<String> types = page > 0 ? List.of() : db.queryForList(VISIBLE + """
            SELECT event_type FROM visible WHERE event_type IS NOT NULL GROUP BY event_type ORDER BY count(DISTINCT post_id) DESC, event_type LIMIT 8
            """, String.class, locationId, false, viewer);
        return Map.of("posts", posts, "more", more, "types", types);
    }

    /** One post from a shared link, whichever food court it is from. */
    public Map<String, Object> post(Long id, String phone) {
        var found = posts(List.of(id), null, true, viewer(phone));
        if (found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This party is no longer on the wall.");
        return found.get(0);
    }

    private List<Map<String, Object>> posts(List<Long> ids, Long locationId, boolean anywhere, Long viewer) {
        if (ids.isEmpty()) return List.of();
        var rows = db.queryForList(VISIBLE + """
            SELECT v.*, s.title, s.show_menu, l.name AS place, o.number_of_people AS guests,
                   round(coalesce(o.estimated_total_amount, o.estimated_amount) / nullif(o.number_of_people, 0)) AS per_guest,
                   (SELECT count(*) FROM wall_likes w WHERE w.post_id = v.post_id) AS likes,
                   EXISTS (SELECT 1 FROM wall_likes w WHERE w.post_id = v.post_id AND w.user_id = CAST(? AS BIGINT)) AS liked,
                   (SELECT string_agg(i.item_name, '|' ORDER BY i.id) FROM party_order_menu_items i WHERE i.party_order_id = o.id) AS menu
            FROM visible v LEFT JOIN hall_of_happiness_submissions s ON s.id = v.submission_id
            LEFT JOIN party_orders o ON o.id = v.party_order_id LEFT JOIN locations l ON l.id = v.location_id
            WHERE v.post_id = ANY(CAST(string_to_array(?, ',') AS BIGINT[])) ORDER BY v.display_order, v.id
            """, locationId, anywhere, viewer, viewer, joined(ids));
        var byId = new LinkedHashMap<Long, Map<String, Object>>();
        for (Long id : ids) byId.put(id, null);
        for (var row : rows) {
            Long id = ((Number) row.get("post_id")).longValue();
            var post = byId.get(id);
            if (post == null) byId.put(id, post = start(id, row));
            @SuppressWarnings("unchecked") var photos = (List<Map<String, Object>>) post.get("photos");
            var photo = new LinkedHashMap<String, Object>();
            photo.put("id", row.get("id")); photo.put("imageUrl", row.get("image_url"));
            photo.put("thumbnailUrl", row.get("thumbnail_url")); photo.put("caption", row.get("caption"));
            photos.add(photo);
        }
        return byId.values().stream().filter(java.util.Objects::nonNull).toList();
    }

    private static Map<String, Object> start(Long id, Map<String, Object> row) {
        var post = new LinkedHashMap<String, Object>();
        post.put("id", id);
        post.put("title", row.get("title"));
        post.put("eventType", row.get("event_type"));
        post.put("caption", row.get("caption"));
        post.put("description", row.get("description"));
        post.put("place", Boolean.TRUE.equals(row.get("is_global")) ? null : row.get("place"));
        post.put("publishedAt", row.get("published_at") == null ? null : ((java.sql.Timestamp) row.get("published_at")).toInstant());
        post.put("sourceType", row.get("source_type"));
        post.put("likes", row.get("likes"));
        post.put("liked", row.get("liked"));
        // What was served and what it cost are the host's to share.
        boolean open = Boolean.TRUE.equals(row.get("show_menu"));
        String menu = (String) row.get("menu");
        post.put("menu", open && menu != null ? Arrays.asList(menu.split("\\|")) : List.of());
        post.put("guests", open ? row.get("guests") : null);
        post.put("perGuest", open ? row.get("per_guest") : null);
        post.put("photos", new ArrayList<Map<String, Object>>());
        return post;
    }

    @Transactional
    public Map<String, Object> love(Long postId, String phone, boolean loved) {
        Long user = user(phone).getId();
        if (loved) {
            post(postId, phone); // only a post they can see
            db.update("INSERT INTO wall_likes (post_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING", postId, user);
        } else db.update("DELETE FROM wall_likes WHERE post_id = ? AND user_id = ?", postId, user);
        return Map.of("liked", loved, "likes", db.queryForObject("SELECT count(*) FROM wall_likes WHERE post_id = ?", Long.class, postId));
    }

    /** Counts each person once per post, so reloading the page changes nothing. */
    @Transactional
    public void seen(List<Long> postIds, boolean booking, String phone) {
        if (postIds == null || postIds.isEmpty()) return;
        Long user = user(phone).getId();
        db.update("""
            INSERT INTO wall_views (post_id, user_id, booked_tap)
            SELECT p.id, ?, CASE WHEN ? THEN now() END FROM hall_of_happiness_photos p
            WHERE p.id = ANY(CAST(string_to_array(?, ',') AS BIGINT[])) AND p.customer_id IS DISTINCT FROM ?
            ON CONFLICT (post_id, user_id) DO UPDATE SET booked_tap = coalesce(wall_views.booked_tap, EXCLUDED.booked_tap)
            """, user, booking, joined(postIds.stream().limit(20).toList()), user);
    }

    /** Loves, people who saw it and parties booked from it, for each post. */
    public List<Map<String, Object>> stats(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return List.of();
        return db.queryForList("""
            SELECT p.id, (SELECT count(*) FROM wall_likes w WHERE w.post_id = p.id) AS "loved",
                   (SELECT count(*) FROM wall_views v WHERE v.post_id = p.id) AS "saw",
                   (SELECT count(*) FROM party_orders o WHERE o.inspired_by_post_id = p.id AND o.status NOT IN ('CANCELLED', 'REJECTED')) AS "booked"
            FROM hall_of_happiness_photos p WHERE p.id = ANY(CAST(string_to_array(?, ',') AS BIGINT[]))
            """, joined(ids.stream().limit(100).toList()));
    }

    // ── Party menus and prices ──────────────────────────────────────────────

    public record Menu(Long id, String kind, String name, String dishes, BigDecimal price, Boolean active, Integer sortOrder) {}

    public List<Map<String, Object>> menus(boolean all) {
        return db.queryForList("""
            SELECT id, kind, name, dishes, price, active, sort_order AS "sortOrder" FROM party_menu
            WHERE active OR ? ORDER BY kind DESC, sort_order, id
            """, all);
    }

    @Transactional
    public List<Map<String, Object>> saveMenu(Menu m, String by) {
        String name = m.name() == null ? "" : m.name().trim(), dishes = m.dishes() == null ? "" : m.dishes().trim();
        boolean menu = "MENU".equals(m.kind());
        if (!menu && !"EXTRA".equals(m.kind())) throw bad("Choose menu or extra.");
        if (name.isEmpty() || name.length() > 80) throw bad("Enter a name of up to 80 letters.");
        if (menu && dishes.isEmpty()) throw bad("Enter the dishes, separated by commas.");
        if (dishes.length() > 500) throw bad("The dish list is too long.");
        if (m.price() == null || m.price().signum() <= 0 || m.price().compareTo(new BigDecimal("1000000")) > 0) throw bad("Enter a price above ₹0.");
        BigDecimal price = m.price().setScale(2, RoundingMode.HALF_UP);
        boolean active = Boolean.TRUE.equals(m.active());
        int order = m.sortOrder() == null ? 99 : m.sortOrder();
        if (m.id() == null) db.update("INSERT INTO party_menu (kind, name, dishes, price, active, sort_order, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
                m.kind(), name, dishes, price, active, order, by);
        else if (db.update("UPDATE party_menu SET name = ?, dishes = ?, price = ?, active = ?, sort_order = ?, updated_by = ?, updated_at = now() WHERE id = ? AND kind = ?",
                name, dishes, price, active, order, by, m.id(), m.kind()) == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This was already deleted.");
        return menus(true);
    }

    @Transactional
    public List<Map<String, Object>> deleteMenu(Long id) { db.update("DELETE FROM party_menu WHERE id = ?", id); return menus(true); }

    public BigDecimal reward() {
        return db.queryForList("SELECT value FROM app_settings WHERE key = ?", String.class, REWARD).stream().findFirst().map(BigDecimal::new).orElse(BigDecimal.ZERO);
    }

    @Transactional
    public BigDecimal setReward(BigDecimal amount) {
        if (amount == null || amount.signum() < 0 || amount.compareTo(new BigDecimal("10000")) > 0 || amount.stripTrailingZeros().scale() > 0)
            throw bad("Enter whole rupees from 0 to 10,000.");
        db.update("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
                REWARD, amount.toBigInteger().toString());
        return reward();
    }

    // ── Booking ─────────────────────────────────────────────────────────────

    public record Plan(List<String> dishes, BigDecimal total) {}

    /** The dishes and total for a menu and extras, always from the saved prices and never from the phone. Null without a menu. */
    public Plan plan(Long menuId, List<Long> extraIds, int guests) {
        if (menuId == null) return null;
        var menu = db.queryForList("SELECT dishes, price FROM party_menu WHERE id = ? AND kind = 'MENU' AND active", menuId);
        if (menu.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "This menu has changed. Please choose again.");
        var dishes = new ArrayList<>(Arrays.stream(((String) menu.get(0).get("dishes")).split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList());
        BigDecimal total = ((BigDecimal) menu.get(0).get("price")).multiply(BigDecimal.valueOf(guests));
        for (Long id : extraIds == null ? List.<Long>of() : extraIds.stream().distinct().toList()) {
            var extra = db.queryForList("SELECT name, price FROM party_menu WHERE id = ? AND kind = 'EXTRA' AND active", id);
            if (extra.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "One of the extras has changed. Please choose again.");
            dishes.add((String) extra.get(0).get("name"));
            total = total.add((BigDecimal) extra.get(0).get("price"));
        }
        return new Plan(dishes, total.setScale(2, RoundingMode.HALF_UP));
    }

    /** Saves the price shown and the post that led here. A host earns nothing from their own booking. */
    @Transactional
    public void attach(Long partyOrderId, Plan plan, Long postId) {
        db.update("""
            UPDATE party_orders o SET quoted_total = ?, inspired_by_post_id = p.id,
              wall_reward_amount = CASE WHEN p.customer_id IS NOT NULL AND p.customer_id <> o.user_id AND ? > 0 THEN ? END
            FROM (SELECT 1) one LEFT JOIN hall_of_happiness_photos p ON p.id = CAST(? AS BIGINT) AND EXISTS (
              SELECT 1 FROM hall_of_happiness_photos a WHERE a.status = 'PUBLISHED' AND (a.id = p.id OR a.submission_id = p.submission_id OR a.joins_photo_id = p.id))
            WHERE o.id = ?
            """, plan == null ? null : plan.total(), reward(), reward(), postId, partyOrderId);
    }

    // ── Results, for the super admin ────────────────────────────────────────

    public Map<String, Object> results(LocalDate from, LocalDate to) {
        if (to.isBefore(from) || from.plusDays(366).isBefore(to)) throw bad("Choose a period of up to a year.");
        var start = from.atStartOfDay(); var end = to.plusDays(1).atStartOfDay();
        var result = new LinkedHashMap<String, Object>(db.queryForMap("""
            SELECT (SELECT count(DISTINCT user_id) FROM wall_views WHERE first_seen >= ? AND first_seen < ?) AS "saw",
                   (SELECT count(DISTINCT user_id) FROM wall_views WHERE booked_tap >= ? AND booked_tap < ?) AS "tapped"
            """, start, end, start, end));
        result.putAll(db.queryForMap("""
            SELECT count(*) AS "asked", count(*) FILTER (WHERE status = 'COMPLETED') AS "done",
                   coalesce(sum(coalesce(estimated_total_amount, estimated_amount)) FILTER (WHERE status = 'COMPLETED'), 0) AS "sales",
                   coalesce(sum(estimated_total_profit) FILTER (WHERE status = 'COMPLETED'), 0) AS "profit",
                   count(*) FILTER (WHERE status = 'COMPLETED' AND estimated_total_profit IS NULL) AS "withoutProfit",
                   coalesce(sum(wall_reward_amount) FILTER (WHERE wall_reward_paid_at IS NOT NULL), 0) AS "rewardsPaid"
            FROM party_orders WHERE inspired_by_post_id IS NOT NULL AND created_at >= ? AND created_at < ?
            """, start, end));
        result.put("top", db.queryForList("""
            SELECT p.id, coalesce(s.title, p.caption, p.event_label) AS "title", p.thumbnail_url AS "thumbnailUrl", count(o.id) AS "asked",
                   count(o.id) FILTER (WHERE o.status = 'COMPLETED') AS "done",
                   coalesce(sum(coalesce(o.estimated_total_amount, o.estimated_amount)) FILTER (WHERE o.status = 'COMPLETED'), 0) AS "sales"
            FROM party_orders o JOIN hall_of_happiness_photos p ON p.id = o.inspired_by_post_id
            LEFT JOIN hall_of_happiness_submissions s ON s.id = p.submission_id
            WHERE o.created_at >= ? AND o.created_at < ? GROUP BY p.id, s.title ORDER BY "sales" DESC, "asked" DESC, p.id DESC LIMIT 5
            """, start, end));
        // Whatever the period, so that nobody is left unpaid.
        result.put("rewardsDue", db.queryForList("""
            SELECT o.id AS "partyOrderId", o.wall_reward_amount AS "amount", h.name AS "hostName", h.phone AS "hostPhone",
                   coalesce(s.title, p.caption, p.event_label) AS "title", coalesce(o.estimated_total_amount, o.estimated_amount) AS "partyValue"
            FROM party_orders o JOIN hall_of_happiness_photos p ON p.id = o.inspired_by_post_id JOIN users h ON h.id = p.customer_id
            LEFT JOIN hall_of_happiness_submissions s ON s.id = p.submission_id
            WHERE o.status = 'COMPLETED' AND o.wall_reward_amount > 0 AND o.wall_reward_paid_at IS NULL AND h.phone NOT LIKE 'deleted-user-%'
            ORDER BY o.id LIMIT 100
            """));
        result.put("waiting", db.queryForObject("SELECT count(*) FROM hall_of_happiness_photos WHERE status IN ('PENDING', 'PENDING_REVIEW', 'CUSTOMER_UPLOAD')", Long.class));
        result.put("reward", reward());
        return result;
    }

    /** Adds the promised money to the host's wallet, once. */
    @Transactional
    public void payReward(Long partyOrderId, String by) {
        if (db.update("""
            UPDATE party_orders SET wall_reward_paid_at = now(), wall_reward_paid_by = ?
            WHERE id = ? AND status = 'COMPLETED' AND wall_reward_amount > 0 AND wall_reward_paid_at IS NULL
            """, by, partyOrderId) == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "This reward is already paid or not due yet.");
        var due = db.queryForMap("""
            SELECT o.wall_reward_amount AS amount, p.customer_id AS host FROM party_orders o
            JOIN hall_of_happiness_photos p ON p.id = o.inspired_by_post_id WHERE o.id = ?
            """, partyOrderId);
        User host = users.findById(((Number) due.get("host")).longValue()).filter(u -> !u.getPhone().startsWith("deleted-user-"))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "This host has closed their account."));
        wallet.creditWallReward(host, partyOrderId, (BigDecimal) due.get("amount"));
    }

    private static String joined(List<Long> ids) { return ids.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(",")); }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private Long viewer(String phone) { return phone == null ? null : users.findByPhone(phone).map(User::getId).orElse(null); }
    private User user(String phone) { return users.findByPhone(phone).orElseThrow(() -> new AccessDeniedException("authentication_required")); }
}
