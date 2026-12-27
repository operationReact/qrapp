package com.broandbro.qrapp.expensebill;

import com.broandbro.qrapp.controller.LocationOperatingExpenseController;
import com.broandbro.qrapp.controller.LocationOperatingExpenseController.ExpenseRequest;
import com.broandbro.qrapp.controller.LocationOperatingExpenseController.Scope;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.sql.Types;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;

/**
 * Upload, AI reading and approval of supplier bills. A bill is only a draft until someone approves it;
 * approval writes one row to the operating expense ledger.
 */
@Service
@Slf4j
public class ExpenseBillService {
    private static final ObjectMapper JSON = new ObjectMapper();
    static final int MAX_ATTEMPTS = 3;
    public record Approval(LocalDate billDate, String category, BigDecimal amount, String vendorName, String billNumber, String summary, List<BillReader.Item> items,
                           BigDecimal taxAmount, Boolean gstCredit) {
        public Approval(LocalDate billDate, String category, BigDecimal amount, String vendorName, String billNumber, String summary, List<BillReader.Item> items) {
            this(billDate, category, amount, vendorName, billNumber, summary, items, null, null);
        }
    }
    static final int MAX_ITEMS = 100;
    static final String ITEMS = """
            (SELECT coalesce(json_agg(json_build_object('name',i.name,'key',i.name_key,'quantity',i.quantity,'unit',i.unit,'rate',i.rate,'amount',i.amount) ORDER BY i.position),'[]')::text
             FROM expense_bill_item i WHERE i.bill_id=b.id) AS "items"
            """;
    public record StoredFile(String name, String contentType, byte[] bytes) {}

    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final BillReader reader;
    /** Reading takes several seconds, so it never holds a web request or a database transaction. */
    private final ExecutorService workers = new ThreadPoolExecutor(2, 2, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(100), r -> {
        Thread t = new Thread(r, "bill-reader");
        t.setDaemon(true);
        return t;
    });

    public ExpenseBillService(JdbcTemplate db, PlatformTransactionManager manager, BillReader reader) {
        this.db = db;
        this.tx = new TransactionTemplate(manager);
        this.reader = reader;
    }

    public Map<String, Object> upload(Authentication auth, Long locationId, String name, byte[] bytes) {
        BillFile file = BillFile.of(name, bytes);
        Long id;
        try {
            id = tx.execute(t -> {
                Scope s = LocationOperatingExpenseController.scope(db, auth, locationId, true);
                return db.queryForObject("""
                    INSERT INTO expense_bill(location_id,operator_id,file_name,content_type,file_bytes,file_hash,page_count,uploaded_by)
                    VALUES(?,?,?,?,?,?,?,?) RETURNING id
                    """, Long.class, locationId, s.operatorId(), file.name(), file.contentType(), file.bytes(), file.hash(), file.pages(), s.userId());
            });
        } catch (DuplicateKeyException e) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "bill_already_uploaded");
        }
        submit(id);
        return Map.of("id", id, "status", "READING");
    }

    /** Bills waiting for a person, newest first. */
    public List<Map<String, Object>> open(Authentication auth, Long locationId) {
        return tx.execute(t -> {
            Scope s = LocationOperatingExpenseController.scope(db, auth, locationId, false);
            var rows = db.queryForList("""
                SELECT b.id,b.status,b.file_name AS "fileName",b.content_type AS "contentType",b.page_count AS "pages",b.vendor_name AS "vendorName",
                  b.vendor_gstin AS "vendorGstin",b.buyer_gstin AS "buyerGstin",b.bill_number AS "billNumber",b.bill_date::text AS "billDate",b.category,b.total_amount AS "totalAmount",
                  b.tax_amount AS "taxAmount",b.summary,b.warnings,b.read_error AS "readError",b.uploaded_at AS "uploadedAt",""" + ITEMS + """
                  ,
                  (SELECT o.status||'|'||coalesce(o.bill_date::text,'') FROM expense_bill o
                    WHERE o.location_id=b.location_id AND o.operator_id IS NOT DISTINCT FROM b.operator_id AND o.id<>b.id
                      AND o.status IN ('REVIEW','APPROVED') AND (o.status='APPROVED' OR o.id<b.id) AND o.total_amount=b.total_amount
                      AND ((b.bill_number IS NOT NULL AND regexp_replace(lower(o.bill_number),'[^a-z0-9]','','g')=regexp_replace(lower(b.bill_number),'[^a-z0-9]','','g'))
                        OR ((b.bill_number IS NULL OR o.bill_number IS NULL) AND o.bill_date=b.bill_date AND lower(o.vendor_name)=lower(b.vendor_name)))
                    ORDER BY o.id DESC LIMIT 1) AS "duplicateOf",
                  EXISTS(SELECT 1 FROM food_court_operating_expense e WHERE e.location_id=b.location_id AND e.operator_id IS NOT DISTINCT FROM b.operator_id
                      AND e.voided_at IS NULL AND e.amount=b.total_amount AND e.expense_date=b.bill_date
                      AND NOT EXISTS(SELECT 1 FROM expense_bill x WHERE x.expense_id=e.id)) AS "manualMatch"
                FROM expense_bill b
                WHERE b.location_id=? AND b.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND b.status IN ('READING','REVIEW','FAILED')
                ORDER BY b.id DESC LIMIT 100
                """, locationId, s.operatorId());
            for (var row : rows) {
                row.put("items", json((String) row.get("items")));
                List<Object> warnings = new ArrayList<>();
                String duplicate = (String) row.remove("duplicateOf");
                boolean manual = Boolean.TRUE.equals(row.remove("manualMatch"));
                if (duplicate != null) warnings.add(duplicate.startsWith("APPROVED")
                        ? "Possible duplicate: a matching bill is already in your expenses." : "Possible duplicate: a matching bill is also waiting here.");
                else if (manual) warnings.add("Possible duplicate: an expense with this date and amount was already typed in.");
                json((String) row.get("warnings")).forEach(w -> warnings.add(w.asText()));
                row.put("warnings", warnings);
            }
            return rows;
        });
    }

    public StoredFile file(Authentication auth, Long locationId, Long id) {
        return tx.execute(t -> {
            Scope s = LocationOperatingExpenseController.scope(db, auth, locationId, false);
            var rows = db.query("SELECT file_name,content_type,file_bytes FROM expense_bill WHERE id=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)",
                    (rs, n) -> new StoredFile(rs.getString(1), rs.getString(2), rs.getBytes(3)), id, locationId, s.operatorId());
            if (rows.size() != 1) throw missing();
            return rows.get(0);
        });
    }

    public Map<String, Object> approve(Authentication auth, Long locationId, Long id, Approval a) {
        String vendor = clean(a == null ? null : a.vendorName(), 120), number = clean(a == null ? null : a.billNumber(), 60), summary = clean(a == null ? null : a.summary(), 160);
        String description = description(vendor, summary, number);
        List<BillReader.Item> items = checked(a == null ? null : a.items());
        ExpenseRequest expense = a == null ? null : new ExpenseRequest(a.billDate(), a.category(), a.amount(), description);
        LocationOperatingExpenseController.validateExpense(expense);
        boolean stock = "MRP_STOCK".equals(a.category()), credit = stock && Boolean.TRUE.equals(a.gstCredit());
        BigDecimal tax = a.taxAmount();
        if (tax != null && (tax.signum() < 0 || tax.scale() > 2 || tax.compareTo(a.amount()) >= 0) || credit && (tax == null || tax.signum() == 0))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_bill_tax");
        return tx.execute(t -> {
            Scope s = LocationOperatingExpenseController.scope(db, auth, locationId, true);
            var found = db.queryForList("SELECT status FROM expense_bill WHERE id=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) FOR UPDATE",
                    String.class, id, locationId, s.operatorId());
            if (found.isEmpty()) throw missing();
            if (!Set.of("REVIEW", "FAILED").contains(found.get(0))) throw new ResponseStatusException(HttpStatus.CONFLICT, "bill_already_handled");
            Long buyer = stock ? stockBuyer(auth, locationId, s) : s.operatorId();
            Long expenseId = db.queryForObject("""
                INSERT INTO food_court_operating_expense(location_id,operator_id,expense_date,category,amount,description,created_by)
                VALUES(?,?,?,?,?,?,?) RETURNING id
                """, Long.class, locationId, buyer, a.billDate(), a.category(), a.amount(), description, s.userId());
            db.update("""
                UPDATE expense_bill SET status='APPROVED',operator_id=?,tax_amount=coalesce(?,tax_amount),gst_credit=?,expense_id=?,vendor_name=?,bill_number=?,summary=?,bill_date=?,category=?,total_amount=?,
                  reviewed_by=?,reviewed_at=now() WHERE id=?
                """, buyer, tax, credit, expenseId, vendor, number, summary, a.billDate(), a.category(), a.amount(), s.userId(), id);
            if (items != null) replaceItems(id, items);
            return Map.of("expenseId", expenseId, "billId", id, "companyStock", stock && s.operatorId() != null && buyer == null);
        });
    }

    /** Whose stock it is follows the location's agreement: the operator's, or Bro & Bro's even at an operator's counter. */
    private Long stockBuyer(Authentication auth, Long locationId, Scope s) {
        if (s.operatorId() == null) return null;
        var seller = db.queryForList("SELECT mrp_seller FROM location_operating_model_revision WHERE location_id=? ORDER BY id DESC LIMIT 1", String.class, locationId);
        if (seller.isEmpty() || !"COMPANY".equals(seller.get(0))) return s.operatorId();
        if (!Boolean.TRUE.equals(db.queryForObject("SELECT role='SUPER_ADMIN' OR is_super_user FROM users WHERE id=?", Boolean.class, s.userId())))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "company_buys_mrp_stock");
        return null;
    }

    public void discard(Authentication auth, Long locationId, Long id) {
        tx.executeWithoutResult(t -> {
            Scope s = LocationOperatingExpenseController.scope(db, auth, locationId, true);
            if (db.update("""
                UPDATE expense_bill SET status='DISCARDED',reviewed_by=?,reviewed_at=now()
                WHERE id=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND status IN ('READING','REVIEW','FAILED')
                """, s.userId(), id, locationId, s.operatorId()) != 1) throw missing();
        });
    }

    public void readAgain(Authentication auth, Long locationId, Long id) {
        tx.executeWithoutResult(t -> {
            Scope s = LocationOperatingExpenseController.scope(db, auth, locationId, true);
            if (db.update("""
                UPDATE expense_bill SET status='READING',read_attempts=0,next_read_at=now(),read_error=NULL
                WHERE id=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND status='FAILED'
                """, id, locationId, s.operatorId()) != 1) throw missing();
        });
        submit(id);
    }

    /** Picks up bills whose reading was interrupted by a restart or is due another try. */
    @Scheduled(fixedDelay = 20_000, initialDelay = 30_000)
    public void resume() {
        db.queryForList("SELECT id FROM expense_bill WHERE status='READING' AND next_read_at<=now() ORDER BY id LIMIT 10", Long.class).forEach(this::submit);
    }
    private void submit(Long id) {
        try { workers.execute(() -> read(id)); }
        catch (RejectedExecutionException e) { log.info("[Bills] Queue full; bill {} will be picked up shortly", id); }
    }

    void read(Long id) {
        try {
            // Claiming moves next_read_at forward, so no other worker or server reads the same bill meanwhile.
            var claimed = db.query("""
                UPDATE expense_bill SET read_attempts=read_attempts+1,next_read_at=now()+interval '4 minutes'
                WHERE id=? AND status='READING' AND next_read_at<=now() RETURNING file_name,content_type,file_bytes,read_attempts
                """, (rs, n) -> Map.entry(new StoredFile(rs.getString(1), rs.getString(2), rs.getBytes(3)), rs.getInt(4)), id);
            if (claimed.isEmpty()) return;
            int attempt = claimed.get(0).getValue();
            // A bill that keeps stopping the server mid-read must not be tried for ever.
            if (attempt > MAX_ATTEMPTS) { fail(id, "ai_unavailable"); return; }
            try {
                StoredFile file = claimed.get(0).getKey();
                BillReader.Draft d = reader.read(file.bytes(), file.contentType());
                if (d.bill()) save(id, d); else fail(id, "not_a_bill");
            } catch (BillReader.ReadFailure e) {
                if (e.retry && attempt < MAX_ATTEMPTS)
                    db.update("UPDATE expense_bill SET next_read_at=now()+make_interval(secs => ?) WHERE id=? AND status='READING'", 15 * attempt, id);
                else fail(id, e.code);
            }
        } catch (RuntimeException e) {
            log.error("[Bills] Could not process bill {}", id, e);
            try { fail(id, "ai_unavailable"); } catch (RuntimeException ignored) { /* resume() tries again */ }
        }
    }
    private void save(Long id, BillReader.Draft d) {
        tx.executeWithoutResult(t -> { if (db.update("""
            UPDATE expense_bill SET status='REVIEW',vendor_name=?,vendor_gstin=?,buyer_gstin=?,bill_number=?,bill_date=?,category=?,total_amount=?,tax_amount=?,
              summary=?,warnings=?,read_error=NULL WHERE id=? AND status='READING'
            """, d.vendor(), d.gstin(), d.buyerGstin(), d.billNumber(), d.date(), d.category(), d.total(), d.tax(), d.summary(), write(d.warnings()), id) == 1) replaceItems(id, d.items()); });
    }
    private void replaceItems(Long id, List<BillReader.Item> items) {
        db.update("DELETE FROM expense_bill_item WHERE bill_id=?", id);
        List<Object[]> rows = new ArrayList<>();
        for (var i : items) rows.add(new Object[]{id, rows.size() + 1, i.name(), i.quantity(), i.unit(), i.rate(), i.amount()});
        if (!rows.isEmpty()) db.batchUpdate("INSERT INTO expense_bill_item(bill_id,position,name,quantity,unit,rate,amount) VALUES(?,?,?,?,?,?,?)", rows,
                new int[]{Types.BIGINT, Types.INTEGER, Types.VARCHAR, Types.NUMERIC, Types.VARCHAR, Types.NUMERIC, Types.NUMERIC});
    }
    /** Items as the reviewer left them. Null means they were not changed. */
    static List<BillReader.Item> checked(List<BillReader.Item> items) {
        if (items == null) return null;
        if (items.size() > MAX_ITEMS) throw invalidItem();
        return items.stream().map(i -> {
            String name = i == null ? null : clean(i.name(), 120);
            if (name == null || bad(i.quantity(), 3, "999999999") || bad(i.rate(), 2, "999999999999.99") || bad(i.amount(), 2, "999999999999.99")) throw invalidItem();
            return BillReader.item(name, i.quantity(), clean(i.unit(), 20), i.rate(), i.amount());
        }).toList();
    }
    private static boolean bad(BigDecimal v, int scale, String max) {
        return v != null && (v.signum() <= 0 || v.stripTrailingZeros().scale() > scale || v.compareTo(new BigDecimal(max)) > 0);
    }
    private static ResponseStatusException invalidItem() { return new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_bill_item"); }

    private void fail(Long id, String code) {
        db.update("UPDATE expense_bill SET status='FAILED',read_error=? WHERE id=? AND status='READING'", code, id);
    }

    static String description(String vendor, String summary, String number) {
        String text = String.join(" · ", java.util.stream.Stream.of(vendor, summary, number == null ? null : "Bill " + number).filter(Objects::nonNull).toList());
        return text.length() > 240 ? text.substring(0, 240) : text;
    }
    private static String clean(String v, int max) {
        if (v == null) return null;
        v = v.replaceAll("[\\p{Cntrl}\\s]+", " ").trim();
        return v.isEmpty() ? null : v.length() > max ? v.substring(0, max).trim() : v;
    }
    static JsonNode json(String v) {
        try { return JSON.readTree(v); } catch (JsonProcessingException e) { return JSON.createArrayNode(); }
    }
    private static String write(Object v) {
        try { return JSON.writeValueAsString(v); } catch (JsonProcessingException e) { return "[]"; }
    }
    static ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "bill_not_found"); }

    @PreDestroy
    void stop() { workers.shutdownNow(); }
}
