package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Set;
import com.broandbro.qrapp.time.BusinessTime;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/location-expenses")
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN','SUPERUSER')")
@Transactional
public class LocationOperatingExpenseController {
    private final JdbcTemplate jdbc;
    public LocationOperatingExpenseController(JdbcTemplate jdbc) { this.jdbc=jdbc; }
    private static final Set<String> CATEGORIES=Set.of("INGREDIENTS","PACKAGING","SALARIES","UTILITIES","RENT","MAINTENANCE","TRANSPORT","COMMISSION","OTHER");
    private record Scope(long userId, Long operatorId) {}
    private Scope scope(Authentication auth, Long locationId) {
        if(auth==null || locationId==null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"location_required");
        // Serialize writes and reads against operating-model revisions, which lock the location.
        if(jdbc.queryForList("SELECT id FROM locations WHERE id=? AND is_active FOR UPDATE",locationId).isEmpty())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"location_access_denied");
        var rows=jdbc.query("""
            SELECT u.id,r.operator_id
            FROM users u JOIN locations l ON l.id=? AND l.is_active
            LEFT JOIN LATERAL (SELECT operator_id FROM location_operating_model_revision
                WHERE location_id=l.id ORDER BY id DESC LIMIT 1) r ON true
            WHERE u.phone=? AND u.active AND NOT u.must_change_password
              AND (u.role='SUPER_ADMIN' OR u.is_super_user OR
                (u.role='ADMIN' AND EXISTS(SELECT 1 FROM user_location_access g
                   WHERE g.user_id=u.id AND g.location_id=l.id AND g.active AND g.role='ADMIN')
                 AND (r.operator_id IS NULL OR EXISTS(SELECT 1 FROM food_court_operator_user m
                   WHERE m.user_id=u.id AND m.operator_id=r.operator_id AND m.active))))
            """,(rs,n)->new Scope(rs.getLong("id"),rs.getObject("operator_id",Long.class)),locationId,auth.getName());
        if(rows.size()!=1) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"location_access_denied");
        return rows.get(0);
    }
    static void validateRange(LocalDate from, LocalDate to) {
        if(from==null || to==null || to.isBefore(from) || ChronoUnit.DAYS.between(from,to)>366)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_expense_period");
    }
    public record ExpenseRequest(LocalDate expenseDate,String category,BigDecimal amount,String description) {}
    static void validateExpense(ExpenseRequest request) {
        if(request==null || request.expenseDate()==null || request.expenseDate().isAfter(BusinessTime.today())
          || request.category()==null || !CATEGORIES.contains(request.category()) || request.amount()==null
          || request.amount().signum()<=0 || request.amount().scale()>2 || request.amount().compareTo(new BigDecimal("999999999999.99"))>0
          || request.description()==null || request.description().isBlank() || request.description().length()>240)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_expense");
    }
    @GetMapping
    public Map<String,Object> list(Authentication auth,@RequestParam Long locationId,@RequestParam LocalDate from,@RequestParam LocalDate to) {
        validateRange(from,to); Scope s=scope(auth,locationId);
        var summary=jdbc.queryForList("""
            SELECT category,sum(amount) AS amount,count(*) AS count FROM food_court_operating_expense
            WHERE location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
              AND expense_date BETWEEN ? AND ? AND voided_at IS NULL GROUP BY category ORDER BY category
            """,locationId,s.operatorId(),from,to);
        var rows=jdbc.queryForList("""
            SELECT id,expense_date AS "expenseDate",category,amount,description,created_at AS "createdAt",
                   voided_at AS "voidedAt",void_reason AS "voidReason"
            FROM food_court_operating_expense WHERE location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
              AND expense_date BETWEEN ? AND ? ORDER BY expense_date DESC,id DESC LIMIT 200
            """,locationId,s.operatorId(),from,to);
        BigDecimal total=summary.stream().map(r->(BigDecimal)r.get("amount")).reduce(BigDecimal.ZERO,BigDecimal::add);
        return Map.of("expenses",rows,"categories",summary,"total",total,"listLimit",200);
    }
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,Object> create(Authentication auth,@RequestParam Long locationId,@RequestBody ExpenseRequest request) {
        validateExpense(request); Scope s=scope(auth,locationId);
        Long id=jdbc.queryForObject("""
            INSERT INTO food_court_operating_expense(location_id,operator_id,expense_date,category,amount,description,created_by)
            VALUES(?,?,?,?,?,?,?) RETURNING id
            """,Long.class,locationId,s.operatorId(),request.expenseDate(),request.category(),request.amount(),request.description().trim(),s.userId());
        return Map.of("id",id);
    }
    public record VoidRequest(String reason) {}
    @PostMapping("/{id}/void")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestBody VoidRequest request) {
        if(request==null || request.reason()==null || request.reason().isBlank() || request.reason().length()>240)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"void_reason_required");
        Scope s=scope(auth,locationId);
        if(jdbc.update("""
            UPDATE food_court_operating_expense SET voided_at=now(),voided_by=?,void_reason=?
            WHERE id=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND voided_at IS NULL
            """,s.userId(),request.reason().trim(),id,locationId,s.operatorId())!=1)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND,"expense_not_found");
    }
}
