package com.broandbro.qrapp.service;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Tells an operator about a party by email and on their devices. Sent once everything is saved, and a failure never undoes that:
 * Bro &amp; Bro sees on the booking whether the operator was reached. The customer's name, number and price are never in it.
 */
@Service
public class PartyAlerts {
    private static final Logger log = LoggerFactory.getLogger(PartyAlerts.class);
    private static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("EEE d MMMM", Locale.ENGLISH), TIME = DateTimeFormatter.ofPattern("d MMMM, h:mm a", Locale.ENGLISH);
    private final JdbcTemplate db;
    private final OperatorEmailService email;
    private final WebPushService push;

    public PartyAlerts(JdbcTemplate db, OperatorEmailService email, WebPushService push) { this.db = db; this.email = email; this.push = push; }

    public enum Kind { ASKED, GIVEN, TAKEN_BACK, CANCELLED, PAID }
    /** `replyBy` is already in words. */
    record Party(String event, Integer guests, LocalDateTime when, String venue, String dishes, String location, BigDecimal price, String note, String replyBy, String reason, BigDecimal paid, String reference) {}
    /** The same words for the email and the device. */
    record Words(String title, String text, String button) {}

    /** The customer or the team cancelled: whoever was cooking has to stop. Operators who only sent a price see it in the app. */
    public void cancelled(Long partyOrderId) {
        for (Long bid : db.queryForList("SELECT id FROM party_operator_bid WHERE party_order_id = ? AND status IN ('CHOSEN', 'ACCEPTED')", Long.class, partyOrderId)) tell(bid, Kind.CANCELLED);
    }

    public void tell(Long bidId, Kind kind) {
        var row = db.queryForMap("""
            SELECT b.location_id, l.name AS location, b.agreed_price, b.our_note, b.reply_by, b.reason, b.paid_amount, b.paid_reference, p.event_type, p.number_of_people, p.event_date_time, p.venue,
                   (SELECT string_agg(i.item_name, ', ' ORDER BY i.id) FROM party_order_menu_items i WHERE i.party_order_id = p.id) AS dishes,
                   (SELECT o.email FROM operator_onboarding o WHERE o.operator_id = b.operator_id AND o.status = 'ACTIVE' ORDER BY (o.location_id = b.location_id) DESC, o.id DESC LIMIT 1) AS email,
                   (SELECT o.contact_name FROM operator_onboarding o WHERE o.operator_id = b.operator_id AND o.status = 'ACTIVE' ORDER BY (o.location_id = b.location_id) DESC, o.id DESC LIMIT 1) AS contact
            FROM party_operator_bid b JOIN party_orders p ON p.id = b.party_order_id JOIN locations l ON l.id = b.location_id WHERE b.id = ?
            """, bidId);
        var people = db.queryForList("SELECT DISTINCT u.id FROM users u JOIN user_location_access a ON a.user_id = u.id WHERE a.location_id = ? AND a.active AND u.active AND u.role = 'ADMIN'", Long.class, row.get("location_id"));
        var replyBy = (java.sql.Timestamp) row.get("reply_by");
        var when = (java.sql.Timestamp) row.get("event_date_time");
        var party = new Party((String) row.get("event_type"), (Integer) row.get("number_of_people"), when == null ? null : when.toLocalDateTime(), (String) row.get("venue"), (String) row.get("dishes"),
                (String) row.get("location"), (BigDecimal) row.get("agreed_price"), (String) row.get("our_note"), replyBy == null ? null : TIME.format(replyBy.toInstant().atZone(ZONE)),
                (String) row.get("reason"), (BigDecimal) row.get("paid_amount"), (String) row.get("paid_reference"));
        String address = (String) row.get("email"), contact = (String) row.get("contact");
        afterCommit(() -> {
            Words words = words(kind, party);
            int devices = push.send(people, new WebPushService.Alert(words.title(), words.text(), "/admin/party-orders", "party-" + bidId));
            String sent = "NO_ADDRESS";
            if (address != null && !address.isBlank()) try {
                email.sendPartyAlert(new OperatorEmailService.PartyAlertMail(address, contact, words.title(), words.text(), facts(kind, party), words.button()));
                sent = "SENT";
            } catch (RuntimeException e) { sent = "FAILED"; log.warn("Party alert {} for bid {} was not emailed: {}", kind, bidId, e.getClass().getSimpleName()); }
            db.update("UPDATE party_operator_bid SET email_status = ?, alerted_devices = ?, alerted_at = now() WHERE id = ?", sent, devices, bidId);
        });
    }

    static Words words(Kind kind, Party party) {
        String what = event(party) + " for " + party.guests() + " guests" + (party.when() == null ? "" : " on " + DAY.format(party.when())) + ", from " + party.location();
        return switch (kind) {
            case ASKED -> new Words("Send your price for a party", what + "." + (party.replyBy() == null ? "" : " Answer by " + party.replyBy() + "."), "Send my price");
            case GIVEN -> new Words("A party for " + rupees(party.price()) + ". Accept it?", what + ". It's yours once you accept it in the app.", "See and accept");
            case TAKEN_BACK -> new Words("This party is no longer yours", what + "." + (party.reason() == null ? "" : " " + party.reason()) + " Please don't prepare it.", "See your parties");
            case CANCELLED -> new Words("The party is cancelled", what + ". Please don't prepare it. If you already bought ingredients, call us.", "See your parties");
            case PAID -> new Words(rupees(party.paid()) + " paid to you", what + ". Bank reference " + party.reference() + ".", "See your parties");
        };
    }
    /** For the email only: what they need to work out a price or start planning. */
    static List<String[]> facts(Kind kind, Party party) {
        if (kind != Kind.ASKED && kind != Kind.GIVEN) return List.of();
        var facts = new java.util.ArrayList<String[]>();
        if (kind == Kind.GIVEN) facts.add(new String[] {"You receive", rupees(party.price()) + ", after all deductions"});
        if (party.when() != null) facts.add(new String[] {"When", DAY.format(party.when()) + ", " + DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH).format(party.when())});
        facts.add(new String[] {"Guests", String.valueOf(party.guests())});
        if (party.dishes() != null) facts.add(new String[] {"Food", party.dishes()});
        if (party.venue() != null) facts.add(new String[] {"Place", party.venue()});
        if (party.note() != null) facts.add(new String[] {"From Bro & Bro", party.note()});
        return facts;
    }
    private static String event(Party party) { String event = party.event() == null ? "" : party.event().trim(); return event.isEmpty() || event.equalsIgnoreCase("Other") ? "Party" : event.equalsIgnoreCase("Corporate") ? "Office party" : event; }
    /** Rupees the Indian way: 1,50,000. Java itself only groups in threes. */
    static String rupees(BigDecimal amount) {
        String text = amount.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString(), whole = text.substring(0, text.length() - 3), paise = text.substring(text.length() - 3);
        String last = whole.length() > 3 ? whole.substring(whole.length() - 3) : whole, before = whole.substring(0, whole.length() - last.length());
        return "₹" + (before.isEmpty() ? "" : before.replaceAll("(?<=\\d)(?=(\\d\\d)+$)", ",") + ",") + last + (paise.equals(".00") ? "" : paise);
    }

    private static void afterCommit(Runnable send) {
        Runnable safe = () -> { try { send.run(); } catch (RuntimeException e) { log.warn("A party alert failed: {}", e.getClass().getSimpleName()); } };
        if (!TransactionSynchronizationManager.isSynchronizationActive()) { safe.run(); return; }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() { CompletableFuture.runAsync(safe); }
        });
    }
}
