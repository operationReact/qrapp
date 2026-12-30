package com.broandbro.qrapp.expensebill;

import com.broandbro.qrapp.controller.LocationOperatingExpenseController;
import com.broandbro.qrapp.controller.LocationOperatingExpenseController.Scope;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** Finding recorded expenses again: by date, category, supplier, bill number or anything bought. */
@Service
public class ExpenseHistoryService {
    static final int PAGE = 50;
    private final JdbcTemplate db;
    private final TransactionTemplate tx;

    public ExpenseHistoryService(JdbcTemplate db, PlatformTransactionManager manager) {
        this.db = db;
        this.tx = new TransactionTemplate(manager);
        this.tx.setReadOnly(true);
    }
    private <T> T scoped(Authentication auth, Long locationId, Function<Long, T> work) {
        return tx.execute(t -> {
            Scope s = LocationOperatingExpenseController.scope(db, auth, locationId, false);
            return work.apply(s.operatorId());
        });
    }

    public Map<String, Object> expenses(Authentication auth, Long locationId, LocalDate from, LocalDate to, String q, String category, int offset) {
        LocationOperatingExpenseController.validateRange(from, to);
        String search = q == null || q.isBlank() ? null : q.trim().substring(0, Math.min(q.trim().length(), 80));
        String only = category == null || category.isBlank() ? null : category;
        int start = Math.max(0, Math.min(offset, 100_000));
        var rows = scoped(auth, locationId, operator -> db.queryForList("""
            SELECT e.id,e.expense_date::text AS "expenseDate",e.category,e.amount,e.description,(e.voided_at IS NOT NULL) AS "voided",e.void_reason AS "voidReason",
              b.id AS "billId",b.vendor_name AS "vendorName",b.bill_number AS "billNumber",b.summary,
              (SELECT count(*) FROM expense_bill_item i WHERE i.bill_id=b.id) AS "itemCount",
              (SELECT string_agg(i.name,', ' ORDER BY i.position) FROM expense_bill_item i WHERE i.bill_id=b.id
                 AND CAST(? AS TEXT) IS NOT NULL AND position(lower(CAST(? AS TEXT)) IN lower(i.name))>0) AS "matchedItems"
            FROM food_court_operating_expense e LEFT JOIN expense_bill b ON b.expense_id=e.id
            WHERE e.location_id=? AND (e.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) OR (e.category='STOCK' AND e.operator_id IS NULL AND CAST(? AS BOOLEAN)))
              AND (CAST(? AS TEXT) IS NULL OR e.category=CAST(? AS TEXT))
              AND CASE WHEN CAST(? AS TEXT) IS NULL THEN e.expense_date BETWEEN ? AND ? ELSE
                position(lower(CAST(? AS TEXT)) IN lower(concat_ws(' ',e.description,b.vendor_name,b.bill_number,b.vendor_gstin)))>0
                OR EXISTS(SELECT 1 FROM expense_bill_item i WHERE i.bill_id=b.id AND position(lower(CAST(? AS TEXT)) IN lower(i.name))>0) END
            ORDER BY e.expense_date DESC,e.id DESC LIMIT ? OFFSET ?
            """, search, search, locationId, operator, LocationOperatingExpenseController.superAdmin(auth), only, only, search, from, to, search, search, PAGE + 1, start));
        boolean more = rows.size() > PAGE;
        return Map.of("expenses", more ? rows.subList(0, PAGE) : rows, "more", more);
    }

    /** Everything bought in the period, with the latest price and the one before it (same unit, any date). */
    public List<Map<String, Object>> items(Authentication auth, Long locationId, LocalDate from, LocalDate to) {
        LocationOperatingExpenseController.validateRange(from, to);
        return scoped(auth, locationId, operator -> db.queryForList("""
            WITH bought AS (
              SELECT i.*,b.bill_date,b.vendor_name FROM expense_bill_item i JOIN expense_bill b ON b.id=i.bill_id
              WHERE b.location_id=? AND b.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND b.status='APPROVED'
            ), period AS (
              SELECT *,row_number() OVER (PARTITION BY name_key ORDER BY bill_date DESC,bill_id DESC,position) AS rn FROM bought WHERE bill_date BETWEEN ? AND ?
            ), totals AS (
              SELECT name_key,count(DISTINCT bill_id) AS times,sum(amount) AS total,
                CASE WHEN count(DISTINCT coalesce(unit,''))=1 AND count(*)=count(quantity) THEN sum(quantity) END AS quantity
              FROM period GROUP BY name_key
            )
            SELECT p.name_key AS "key",p.name,p.unit,p.rate AS "lastRate",p.bill_date::text AS "lastDate",p.vendor_name AS "lastVendor",
              t.times,t.total,t.quantity,
              (SELECT o.rate FROM bought o WHERE o.name_key=p.name_key AND o.unit IS NOT DISTINCT FROM p.unit AND o.rate IS NOT NULL
                 AND (o.bill_date,o.bill_id)<(p.bill_date,p.bill_id) ORDER BY o.bill_date DESC,o.bill_id DESC LIMIT 1) AS "previousRate"
            FROM period p JOIN totals t ON t.name_key=p.name_key WHERE p.rn=1 ORDER BY t.total DESC NULLS LAST,p.name LIMIT 500
            """, locationId, operator, from, to));
    }

    public List<Map<String, Object>> purchases(Authentication auth, Long locationId, String key) {
        return scoped(auth, locationId, operator -> db.queryForList("""
            SELECT i.id,i.name,i.quantity,i.unit,i.rate,i.amount,b.id AS "billId",b.page_count AS "pages",b.bill_date::text AS "date",b.vendor_name AS "vendorName"
            FROM expense_bill_item i JOIN expense_bill b ON b.id=i.bill_id
            WHERE b.location_id=? AND b.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND b.status='APPROVED' AND i.name_key=?
            ORDER BY b.bill_date DESC,b.id DESC,i.position LIMIT 100
            """, locationId, operator, key));
    }

    public List<Map<String, Object>> suppliers(Authentication auth, Long locationId, LocalDate from, LocalDate to) {
        LocationOperatingExpenseController.validateRange(from, to);
        return scoped(auth, locationId, operator -> db.queryForList("""
            SELECT max(vendor_name) AS "name",count(*) AS "bills",sum(total_amount) AS "total",max(bill_date)::text AS "lastDate"
            FROM expense_bill WHERE location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND status='APPROVED'
              AND vendor_name IS NOT NULL AND bill_date BETWEEN ? AND ?
            GROUP BY lower(vendor_name) ORDER BY sum(total_amount) DESC LIMIT 200
            """, locationId, operator, from, to));
    }

    public Map<String, Object> bill(Authentication auth, Long locationId, Long id) {
        return scoped(auth, locationId, operator -> {
            var rows = db.queryForList("""
                SELECT b.id,b.file_name AS "fileName",b.content_type AS "contentType",b.page_count AS "pages",b.vendor_name AS "vendorName",b.vendor_gstin AS "vendorGstin",
                  b.bill_number AS "billNumber",b.bill_date::text AS "billDate",b.category,b.total_amount AS "totalAmount",b.tax_amount AS "taxAmount",b.summary,
                """ + ExpenseBillService.ITEMS + """
                FROM expense_bill b WHERE b.id=? AND b.location_id=? AND b.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
                """, id, locationId, operator);
            if (rows.size() != 1) throw ExpenseBillService.missing();
            var row = rows.get(0);
            row.put("items", ExpenseBillService.json((String) row.get("items")));
            return row;
        });
    }
}
