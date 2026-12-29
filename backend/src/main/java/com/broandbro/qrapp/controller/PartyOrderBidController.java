package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.PartyAlerts;
import com.broandbro.qrapp.service.UserService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Operators send a price for a party, Bro &amp; Bro gives it to one of them, and that operator accepts it. The operator never sees the
 * customer's price or budget, or what others asked for, and gets the customer's name and number only after accepting.
 */
@RestController
@RequestMapping("/api/admin/party-bids")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class PartyOrderBidController {
    private static final String OPERATORS = "hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN')";
    /** A party that is still to be cooked. */
    private static final String OPEN_PARTY = "('NEW', 'UNDER_REVIEW', 'PENDING_ESTIMATE', 'ESTIMATE_SENT', 'ESTIMATE_EXPIRED', 'ADVANCE_PENDING', 'CONFIRMED')";
    private final JdbcTemplate db;
    private final UserService users;
    private final LocationAccessService access;
    private final PartyAlerts alerts;

    public PartyOrderBidController(JdbcTemplate db, UserService users, LocationAccessService access, PartyAlerts alerts) { this.db = db; this.users = users; this.access = access; this.alerts = alerts; }

    public record Ask(Long partyOrderId, List<Long> locationIds, String note, Instant replyBy) {}
    public record Give(Long partyOrderId, Long locationId, BigDecimal price, String note) {}
    public record Reason(String reason) {}
    public record Payment(BigDecimal amount, String reference) {}
    public record Price(BigDecimal price, String note) {}

    // ---- For Bro & Bro ----

    /** Food courts that an operator runs now. */
    @GetMapping("/operators")
    public List<Map<String, Object>> operators() {
        return db.queryForList("SELECT l.id AS \"locationId\", l.name AS \"locationName\", op.legal_name AS \"operatorName\" FROM locations l " + CURRENT_OPERATOR
                + " JOIN food_court_operator op ON op.id = r.operator_id WHERE l.is_active ORDER BY l.name");
    }
    private static final String CURRENT_OPERATOR = """
        JOIN LATERAL (SELECT operating_model, operator_id FROM location_operating_model_revision WHERE location_id = l.id ORDER BY id DESC LIMIT 1) r
          ON r.operating_model = 'OPERATOR_MANAGED'
        """;

    @GetMapping
    public List<Map<String, Object>> all() {
        return db.queryForList("""
            SELECT b.id, b.party_order_id AS "partyOrderId", b.location_id AS "locationId", l.name AS "locationName", op.legal_name AS "operatorName", b.status,
                   b.our_note AS "ourNote", b.reply_by AS "replyBy", b.price, b.operator_note AS "operatorNote", b.agreed_price AS "agreedPrice", b.reason,
                   b.paid_amount AS "paidAmount", b.paid_reference AS "paidReference", b.paid_at AS "paidAt", b.accepted_at AS "acceptedAt", b.delivered_at AS "deliveredAt",
                   b.email_status AS "emailStatus", b.alerted_devices AS "alertedDevices"
            FROM party_operator_bid b JOIN locations l ON l.id = b.location_id LEFT JOIN food_court_operator op ON op.id = b.operator_id ORDER BY b.price NULLS LAST, b.id
            """);
    }

    /** Asks operators for a price. Asking one again starts afresh, unless their price is already in. */
    @PostMapping("/ask")
    @Transactional
    public void ask(@RequestBody Ask request, Authentication auth) {
        openParty(request.partyOrderId());
        requireNotGiven(request.partyOrderId());
        if (request.locationIds() == null || request.locationIds().isEmpty()) throw bad("Choose at least one operator.");
        if (request.replyBy() != null && request.replyBy().isBefore(Instant.now())) throw bad("Choose a later time to answer by.");
        String note = text(request.note(), null);
        for (Long location : new java.util.TreeSet<>(request.locationIds())) {
            Object operator = operatorOf(location);
            var bid = db.queryForMap("""
                INSERT INTO party_operator_bid (party_order_id, location_id, operator_id, status, our_note, reply_by, created_by) VALUES (?, ?, ?, 'ASKED', ?, ?, ?)
                ON CONFLICT (party_order_id, location_id) DO UPDATE SET operator_id = excluded.operator_id, our_note = excluded.our_note, reply_by = excluded.reply_by, reason = NULL,
                  asked_at = now(), agreed_price = NULL, chosen_at = NULL, accepted_at = NULL,
                  status = CASE WHEN party_operator_bid.status = 'PRICED' THEN 'PRICED' ELSE 'ASKED' END,
                  price = CASE WHEN party_operator_bid.status = 'PRICED' THEN party_operator_bid.price END,
                  operator_note = CASE WHEN party_operator_bid.status = 'PRICED' THEN party_operator_bid.operator_note END
                RETURNING id, status
                """, request.partyOrderId(), location, operator, note, time(request.replyBy()), auth.getName());
            if ("ASKED".equals(bid.get("status"))) alerts.tell(((Number) bid.get("id")).longValue(), PartyAlerts.Kind.ASKED);
        }
    }

    /** Gives the party to one operator at a price: the one they sent, or ours. It is theirs once they accept it. */
    @PostMapping("/give")
    @Transactional
    public void give(@RequestBody Give request, Authentication auth) {
        openParty(request.partyOrderId());
        requireNotGiven(request.partyOrderId());
        BigDecimal price = price(request.price());
        String note = text(request.note(), null);
        Object operator = operatorOf(request.locationId());
        Long bid = db.queryForObject("""
            INSERT INTO party_operator_bid (party_order_id, location_id, operator_id, status, our_note, agreed_price, chosen_at, created_by) VALUES (?, ?, ?, 'CHOSEN', ?, ?, now(), ?)
            ON CONFLICT (party_order_id, location_id) DO UPDATE SET status = 'CHOSEN', operator_id = excluded.operator_id, agreed_price = excluded.agreed_price, chosen_at = now(),
              our_note = coalesce(excluded.our_note, party_operator_bid.our_note), reason = NULL, accepted_at = NULL
            RETURNING id
            """, Long.class, request.partyOrderId(), request.locationId(), operator, note, price, auth.getName());
        alerts.tell(bid, PartyAlerts.Kind.GIVEN);
    }

    /** Takes the party back, so that it can go to someone else. */
    @PostMapping("/{id}/take-back")
    @Transactional
    public void takeBack(@PathVariable long id, @RequestBody Reason request) {
        lock(id);
        if (db.update("UPDATE party_operator_bid SET status = 'CLOSED', reason = ? WHERE id = ? AND status IN ('CHOSEN', 'ACCEPTED') AND paid_at IS NULL", text(request.reason(), "Tell the operator why."), id) != 1)
            throw conflict("This party can't be taken back now.");
        alerts.tell(id, PartyAlerts.Kind.TAKEN_BACK);
    }

    /** Records a payment that was made to the operator outside the app. */
    @PostMapping("/{id}/paid")
    @Transactional
    public void paid(@PathVariable long id, @RequestBody Payment request, Authentication auth) {
        lock(id);
        BigDecimal amount = price(request.amount());
        String reference = text(request.reference(), "Enter the bank reference (UTR) of the payment.");
        if (reference.length() > 200) throw bad("Keep the reference under 200 letters.");
        if (db.update("UPDATE party_operator_bid SET paid_amount = ?, paid_reference = ?, paid_at = now(), paid_by = ? WHERE id = ? AND status IN ('ACCEPTED', 'DELIVERED') AND paid_at IS NULL",
                amount, reference, auth.getName(), id) != 1) throw conflict("This payment is already recorded, or the operator hasn't accepted the party.");
        alerts.tell(id, PartyAlerts.Kind.PAID);
    }

    // ---- For the operator ----

    @GetMapping("/mine")
    @PreAuthorize(OPERATORS)
    @Transactional(readOnly = true)
    public List<Map<String, Object>> mine(@RequestParam Long locationId, Authentication auth) {
        requireLocation(locationId, auth);
        return db.queryForList("""
            SELECT b.id, b.party_order_id AS "partyOrderId", b.status, b.our_note AS "ourNote", b.reply_by AS "replyBy", b.price, b.operator_note AS "operatorNote", b.agreed_price AS "agreedPrice",
                   b.reason, b.paid_amount AS "paidAmount", b.paid_reference AS "paidReference", b.paid_at AS "paidAt", b.delivered_at AS "deliveredAt",
                   p.event_type AS "eventType", p.event_date_time AS "eventDateTime", p.number_of_people AS "numberOfPeople", p.venue, p.special_notes AS "specialNotes",
                   p.status IN ('CANCELLED', 'REJECTED') AS "cancelled", p.status IN ('CONFIRMED', 'DELIVERED', 'COMPLETED') AS "booked",
                   (SELECT string_agg(i.item_name, ', ' ORDER BY i.id) FROM party_order_menu_items i WHERE i.party_order_id = p.id) AS "dishes",
                   CASE WHEN b.status IN ('ACCEPTED', 'DELIVERED') THEN p.user_name END AS "customerName",
                   CASE WHEN b.status IN ('ACCEPTED', 'DELIVERED') THEN p.user_phone END AS "customerPhone"
            FROM party_operator_bid b JOIN party_orders p ON p.id = b.party_order_id
            WHERE b.location_id = ? AND b.operator_id IS NOT DISTINCT FROM (SELECT operator_id FROM location_operating_model_revision WHERE location_id = b.location_id ORDER BY id DESC LIMIT 1)
            ORDER BY p.event_date_time DESC LIMIT 300
            """, locationId);
    }

    /** Parties that wait for this operator: a price to send, or a party to accept. */
    @GetMapping("/waiting")
    @PreAuthorize(OPERATORS)
    @Transactional(readOnly = true)
    public Map<String, Object> waiting(@RequestParam Long locationId, Authentication auth) {
        requireLocation(locationId, auth);
        return Map.of("count", db.queryForObject("SELECT count(*) FROM party_operator_bid b JOIN party_orders p ON p.id = b.party_order_id WHERE b.location_id = ? AND p.status IN " + OPEN_PARTY
                + " AND (b.status = 'CHOSEN' OR (b.status = 'ASKED' AND (b.reply_by IS NULL OR b.reply_by > now())))", Integer.class, locationId));
    }

    @PostMapping("/{id}/price")
    @PreAuthorize(OPERATORS)
    @Transactional
    public void price(@PathVariable long id, @RequestBody Price request, Authentication auth) {
        var bid = answerable(id, auth);
        if (!Set.of("ASKED", "PRICED", "DECLINED").contains((String) bid.get("status"))) throw moved();
        if (Boolean.TRUE.equals(bid.get("late"))) throw conflict("The time to send a price is over. Call Bro & Bro if you still want this party.");
        requireNotGiven(((Number) bid.get("party_order_id")).longValue());
        db.update("UPDATE party_operator_bid SET status = 'PRICED', price = ?, operator_note = ?, priced_at = now(), reason = NULL WHERE id = ?", price(request.price()), text(request.note(), null), id);
    }

    /** Says yes to the party at the price shown. From here the operator has to deliver it. */
    @PostMapping("/{id}/accept")
    @PreAuthorize(OPERATORS)
    @Transactional
    public void accept(@PathVariable long id, @RequestBody Price request, Authentication auth) {
        var bid = answerable(id, auth);
        if (!"CHOSEN".equals(bid.get("status"))) throw moved();
        if (request.price() == null || request.price().compareTo((BigDecimal) bid.get("agreed_price")) != 0) throw conflict("The price has changed. Check it and accept again.");
        db.update("UPDATE party_operator_bid SET status = 'ACCEPTED', accepted_at = now(), accepted_by = ? WHERE id = ?", auth.getName(), id);
        db.update("UPDATE party_operator_bid SET status = 'CLOSED' WHERE party_order_id = ? AND id <> ? AND status IN ('ASKED', 'PRICED')", bid.get("party_order_id"), id);
    }

    @PostMapping("/{id}/decline")
    @PreAuthorize(OPERATORS)
    @Transactional
    public void decline(@PathVariable long id, @RequestBody Reason request, Authentication auth) {
        var bid = answerable(id, auth);
        if (!Set.of("ASKED", "PRICED", "CHOSEN").contains((String) bid.get("status"))) throw moved();
        db.update("UPDATE party_operator_bid SET status = 'DECLINED', reason = ? WHERE id = ?", text(request.reason(), null), id);
    }

    @PostMapping("/{id}/delivered")
    @PreAuthorize(OPERATORS)
    @Transactional
    public void delivered(@PathVariable long id, Authentication auth) {
        var bid = lock(id);
        requireLocation(((Number) bid.get("location_id")).longValue(), auth);
        if (!Set.of("CONFIRMED", "DELIVERED", "COMPLETED").contains((String) bid.get("party_status"))) throw conflict("This party isn't booked yet.");
        if (db.update("UPDATE party_operator_bid SET status = 'DELIVERED', delivered_at = now() WHERE id = ? AND status = 'ACCEPTED'", id) != 1) throw moved();
    }

    // ---- Helpers ----

    /** An open party's bid that this person may answer, locked so that two answers can't cross. */
    private Map<String, Object> answerable(long id, Authentication auth) {
        var bid = lock(id);
        requireLocation(((Number) bid.get("location_id")).longValue(), auth);
        if (!Boolean.TRUE.equals(bid.get("open"))) throw conflict("This party was cancelled or is already over.");
        return bid;
    }
    private Map<String, Object> lock(long id) {
        db.queryForList("SELECT p.id FROM party_orders p JOIN party_operator_bid b ON b.party_order_id = p.id WHERE b.id = ? FOR UPDATE OF p", id);
        return db.queryForList("SELECT b.*, coalesce(b.reply_by < now(), false) AS late, p.status AS party_status, p.status IN " + OPEN_PARTY
                + " AS open FROM party_operator_bid b JOIN party_orders p ON p.id = b.party_order_id WHERE b.id = ? FOR UPDATE OF b", id)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This party wasn't found."));
    }
    private void openParty(Long id) {
        var party = db.queryForList("SELECT status IN " + OPEN_PARTY + " AS open FROM party_orders WHERE id = ? FOR UPDATE", id);
        if (party.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This party wasn't found.");
        if (!Boolean.TRUE.equals(party.get(0).get("open"))) throw conflict("This party was cancelled or is already over.");
    }
    private void requireNotGiven(Long party) {
        if (db.queryForObject("SELECT count(*) FROM party_operator_bid WHERE party_order_id = ? AND status IN ('CHOSEN', 'ACCEPTED', 'DELIVERED')", Integer.class, party) > 0)
            throw conflict("This party is already given to an operator. Take it back first.");
    }
    private Object operatorOf(Long location) {
        return db.queryForList("SELECT r.operator_id FROM locations l " + CURRENT_OPERATOR + " WHERE l.id = ? AND l.is_active", location).stream().findFirst()
                .orElseThrow(() -> bad("Choose a food court that an operator runs.")).get("operator_id");
    }
    private void requireLocation(Long location, Authentication auth) {
        User user = users.findByPhone(auth.getName()).orElseThrow();
        access.requireLocationAccess(user, location);
    }
    private static java.sql.Timestamp time(Instant value) { return value == null ? null : java.sql.Timestamp.from(value); }
    private static BigDecimal price(BigDecimal value) {
        if (value == null || value.compareTo(BigDecimal.ONE) < 0 || value.compareTo(new BigDecimal("99999999")) > 0) throw bad("Enter a price for the whole party.");
        return value.setScale(2, RoundingMode.HALF_UP);
    }
    private static String text(String value, String needed) {
        String clean = value == null || value.isBlank() ? null : value.trim();
        if (clean == null && needed != null) throw bad(needed);
        if (clean != null && clean.length() > 1000) throw bad("Keep it under 1,000 letters.");
        return clean;
    }
    private static ResponseStatusException moved() { return conflict("Bro & Bro has already moved on with this party. Refresh to see where it is."); }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
}
