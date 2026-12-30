package com.broandbro.qrapp.service;

import com.broandbro.qrapp.time.BusinessTime;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Keeps a copy of Razorpay's payouts to the bank. The webhook reports a payout at once; the regular check fills in what is
 * inside it, and also finds payouts that failed or whose webhook was missed. Reading only: it never moves money.
 */
@Service
public class RazorpaySettlementService {
    private static final Logger log = LoggerFactory.getLogger(RazorpaySettlementService.class);
    static final Duration FIRST_LOOK_BACK = Duration.ofDays(180), LOOK_BACK = Duration.ofDays(14);
    /** Each payout needs up to three calls to Razorpay, so a long history is filled in over several runs. */
    private static final int DETAILS_PER_RUN = 15;

    private final JdbcTemplate db;
    private final RazorpayService razorpay;
    private final ReentrantLock running = new ReentrantLock();
    private volatile Instant checkedAt;
    private volatile boolean failed;

    public RazorpaySettlementService(JdbcTemplate db, RazorpayService razorpay) {
        this.db = db;
        this.razorpay = razorpay;
    }

    /** When Razorpay was last read without a problem, or null since the server started. */
    public Instant checkedAt() { return checkedAt; }
    public boolean lastCheckFailed() { return failed; }

    /** A payout reported by a signed webhook. Which account it came from is filled in by the next check. */
    public boolean received(JsonNode settlement) { return save(null, settlement); }

    @Scheduled(initialDelay = 75_000, fixedDelay = 600_000)
    public void checkRegularly() { check(); }

    /** False when a check is already running. */
    public boolean check() {
        if (!running.tryLock()) return false;
        try {
            boolean ok = true;
            for (String account : razorpay.accountKeys()) {
                // One account being unavailable must not hide the other's payouts.
                try {
                    readAccount(account);
                } catch (RuntimeException ex) {
                    ok = false;
                    log.warn("[Settlements] Razorpay could not be read; will try again | reason={}", ex.getMessage());
                }
            }
            failed = !ok;
            if (ok) checkedAt = Instant.now();
            return true;
        } finally {
            running.unlock();
        }
    }

    private void readAccount(String account) {
        boolean known = Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS (SELECT 1 FROM razorpay_settlement WHERE account_key = ?)", Boolean.class, account));
        razorpay.settlements(account, Instant.now().minus(known ? LOOK_BACK : FIRST_LOOK_BACK)).forEach(item -> save(account, item));

        Map<LocalDate, List<JsonNode>> days = new HashMap<>();
        var waiting = db.queryForList("""
                SELECT id, created_at FROM razorpay_settlement
                WHERE account_key = ? AND NOT lines_complete AND status <> 'failed' AND created_at > now() - interval '200 days'
                  AND (lines_checked_at IS NULL OR lines_checked_at < now() - CASE WHEN created_at < now() - interval '3 days' THEN interval '1 day' ELSE interval '1 hour' END)
                ORDER BY lines_checked_at NULLS FIRST, created_at DESC LIMIT ?""", account, DETAILS_PER_RUN);
        for (var row : waiting) {
            String id = (String) row.get("id");
            LocalDate day = BusinessTime.dateOf(((Timestamp) row.get("created_at")).toInstant());
            // Razorpay may list a payout made around midnight under the day before or after.
            for (LocalDate date : List.of(day, day.plusDays(1), day.minusDays(1))) {
                if (date.isAfter(BusinessTime.today())) continue;
                days.computeIfAbsent(date, key -> razorpay.settlementLines(account, key)).stream()
                        .filter(line -> id.equals(line.path("settlement_id").asText())).forEach(line -> saveLine(id, line));
                if (complete(id)) break;
            }
        }
    }

    /** The details are complete only when they add up to exactly what was paid out. */
    private boolean complete(String id) {
        return Boolean.TRUE.equals(db.queryForObject("""
                UPDATE razorpay_settlement s SET lines_checked_at = now(), lines_complete =
                  EXISTS (SELECT 1 FROM razorpay_settlement_line l WHERE l.settlement_id = s.id)
                  AND s.amount = (SELECT coalesce(sum(l.credit - l.debit), 0) FROM razorpay_settlement_line l WHERE l.settlement_id = s.id)
                WHERE id = ? RETURNING lines_complete""", Boolean.class, id));
    }

    private boolean save(String account, JsonNode item) {
        String id = item.path("id").asText();
        if (!id.matches("setl_[A-Za-z0-9]{1,50}") || !item.path("amount").isIntegralNumber()) return false;
        long created = item.path("created_at").asLong();
        db.update("""
                INSERT INTO razorpay_settlement AS s (id, account_key, amount, status, utr, created_at) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO UPDATE SET account_key = coalesce(excluded.account_key, s.account_key), amount = excluded.amount,
                  status = CASE WHEN s.status = 'processed' THEN s.status ELSE excluded.status END, utr = coalesce(excluded.utr, s.utr),
                  lines_complete = s.lines_complete AND s.amount = excluded.amount""",
                id, account, rupees(item, "amount"), cut(item.path("status").asText("created"), 20), text(item, "utr"),
                Timestamp.from(created > 0 ? Instant.ofEpochSecond(created) : Instant.now()));
        return true;
    }

    private void saveLine(String id, JsonNode line) {
        String type = cut(line.path("type").asText(), 30), entity = text(line, "entity_id");
        if (type.isBlank() || entity == null) return;
        long created = line.path("created_at").asLong();
        db.update("""
                INSERT INTO razorpay_settlement_line (settlement_id, type, entity_id, payment_id, order_id, method, amount, tax, credit, debit, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (settlement_id, type, entity_id) DO UPDATE SET payment_id = excluded.payment_id, order_id = excluded.order_id, method = excluded.method,
                  amount = excluded.amount, tax = excluded.tax, credit = excluded.credit, debit = excluded.debit, created_at = excluded.created_at""",
                id, type, cut(entity, 64), "payment".equals(type) ? cut(entity, 64) : text(line, "payment_id"), text(line, "order_id"), text(line, "method"),
                rupees(line, "amount"), rupees(line, "tax"), rupees(line, "credit"), rupees(line, "debit"), created > 0 ? Timestamp.from(Instant.ofEpochSecond(created)) : null);
    }

    private static BigDecimal rupees(JsonNode node, String field) { return BigDecimal.valueOf(node.path(field).asLong(), 2); }
    private static String cut(String value, int length) { return value.length() > length ? value.substring(0, length) : value; }
    private static String text(JsonNode node, String field) {
        String value = node.path(field).isTextual() ? node.path(field).asText().trim() : "";
        return value.isEmpty() ? null : cut(value, "utr".equals(field) ? 100 : "method".equals(field) ? 30 : 64);
    }

    // ---- What the super admin sees -----------------------------------------------------------------------

    /**
     * Razorpay's charge on a payment is what it kept, so it is read from the credit. Whatever is left between
     * payments, charges, refunds and the payout (adjustments, transfers) is shown as "other" instead of being hidden.
     */
    private static final String TOTALS = """
            count(*) FILTER (WHERE l.type = 'payment') AS "payments", coalesce(sum(l.amount) FILTER (WHERE l.type = 'payment'), 0) AS "collected",
            coalesce(sum(l.amount - l.credit - l.tax) FILTER (WHERE l.type = 'payment'), 0) AS "charges", coalesce(sum(l.tax) FILTER (WHERE l.type = 'payment'), 0) AS "chargesGst",
            count(*) FILTER (WHERE l.type = 'refund') AS "refundCount", coalesce(sum(l.amount) FILTER (WHERE l.type = 'refund'), 0) AS "refunds",
            coalesce(sum(CASE WHEN l.type = 'payment' THEN 0 WHEN l.type = 'refund' THEN l.credit - l.debit + l.amount ELSE l.credit - l.debit END), 0) AS "other"
            """;
    private static final String IN_PERIOD = "(s.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ? AND ?";
    /** The order behind a payment, or behind the payment a refund gave back. */
    private static final String ORDER = "LEFT JOIN LATERAL (SELECT x.id, x.order_number, x.location_id FROM orders x WHERE x.razorpay_payment_id = l.payment_id ORDER BY x.id LIMIT 1) o ON true LEFT JOIN locations loc ON loc.id = o.location_id";
    private static final String TOP_UP = "o.id IS NULL AND EXISTS (SELECT 1 FROM wallet_transactions w WHERE w.provider_order_id = l.order_id)";

    public Map<String, Object> overview(LocalDate from, LocalDate to) {
        List<String> accounts = razorpay.accountKeys();
        String current = accounts.isEmpty() ? "" : accounts.get(0);
        Map<String, Object> result = new HashMap<>();
        result.put("settlements", db.queryForList("""
                SELECT s.id, s.amount, s.status, s.utr, s.created_at AS "createdAt", s.lines_complete AS "complete",
                       s.account_key IS NOT NULL AND s.account_key <> ? AS "oldAccount",
                """ + TOTALS + " FROM razorpay_settlement s LEFT JOIN razorpay_settlement_line l ON l.settlement_id = s.id WHERE " + IN_PERIOD
                + " GROUP BY s.id ORDER BY s.created_at DESC, s.id", current, from, to));
        result.put("locations", db.queryForList("SELECT CASE WHEN o.id IS NOT NULL THEN coalesce(loc.name, 'No location') WHEN " + TOP_UP
                + " THEN 'Wallet top-ups' ELSE 'Not linked to an order' END AS \"name\", sum(l.credit - l.debit) AS \"settled\", " + TOTALS
                + " FROM razorpay_settlement s JOIN razorpay_settlement_line l ON l.settlement_id = s.id " + ORDER
                + " WHERE s.status = 'processed' AND " + IN_PERIOD + " GROUP BY 1 ORDER BY 2 DESC", from, to));
        // Paid online in the last 30 days and in no payout yet. Before Razorpay's charges.
        result.put("onTheWay", db.queryForMap("""
                SELECT count(*) AS "payments", coalesce(sum(amount), 0) AS "amount" FROM (
                  SELECT o.razorpay_order_id AS id, o.grand_total AS amount FROM orders o
                  WHERE o.payment_method = 'RAZORPAY' AND upper(o.payment_status) = 'PAID' AND o.razorpay_payment_id IS NOT NULL AND o.created_at >= ?
                  UNION ALL
                  SELECT w.provider_order_id, w.amount FROM wallet_transactions w
                  WHERE w.type = 'CREDIT' AND w.status = 'SUCCESS' AND w.provider_order_id LIKE 'order\\_%' AND w.created_at >= now() - interval '30 days'
                ) paid WHERE NOT EXISTS (SELECT 1 FROM razorpay_settlement_line l WHERE l.type = 'payment' AND l.order_id = paid.id)
                """, BusinessTime.now().minusDays(30)));
        result.put("checkedAt", checkedAt);
        result.put("problem", failed);
        result.put("connected", !accounts.isEmpty());
        return result;
    }

    public List<Map<String, Object>> lines(String id) {
        return new ArrayList<>(db.queryForList("""
                SELECT l.type, l.entity_id AS "entityId", l.payment_id AS "paymentId", l.method, l.amount, l.credit - l.debit AS "net", l.created_at AS "createdAt",
                       CASE WHEN l.type = 'payment' THEN l.amount - l.credit - l.tax ELSE 0 END AS "charges", CASE WHEN l.type = 'payment' THEN l.tax ELSE 0 END AS "chargesGst",
                       o.id AS "orderId", o.order_number AS "orderNumber", loc.name AS "location",
                """ + "(" + TOP_UP + ") AS \"topUp\" FROM razorpay_settlement_line l " + ORDER + " WHERE l.settlement_id = ? ORDER BY l.created_at DESC NULLS LAST, l.entity_id", id));
    }
}
