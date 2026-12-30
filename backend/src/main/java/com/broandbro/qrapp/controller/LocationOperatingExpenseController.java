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
    static final Set<String> CATEGORIES=Set.of("INGREDIENTS","PACKAGING","SALARIES","UTILITIES","RENT","MAINTENANCE","TRANSPORT","COMMISSION","OTHER");
    public record Scope(long userId, Long operatorId) {}
    private Scope scope(Authentication auth, Long locationId) { return scope(jdbc,auth,locationId,true); }
    /** The caller's access to one location's ledger; also used for the bills that feed it. */
    public static Scope scope(JdbcTemplate jdbc, Authentication auth, Long locationId, boolean lock) {
        if(auth==null || locationId==null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"location_required");
        // Serialize writes and reads against operating-model revisions, which lock the location.
        if(jdbc.queryForList("SELECT id FROM locations WHERE id=? AND is_active"+(lock?" FOR UPDATE":""),locationId).isEmpty())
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
    public static void validateRange(LocalDate from, LocalDate to) {
        if(from==null || to==null || to.isBefore(from) || ChronoUnit.DAYS.between(from,to)>366)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_expense_period");
    }
    public record ExpenseRequest(LocalDate expenseDate,String category,BigDecimal amount,String description) {}
    public static void validateExpense(ExpenseRequest request) {
        if(request==null || request.expenseDate()==null || request.expenseDate().isAfter(BusinessTime.today())
          || request.category()==null || !CATEGORIES.contains(request.category()) || request.amount()==null
          || request.amount().signum()<=0 || request.amount().scale()>2 || request.amount().compareTo(new BigDecimal("999999999999.99"))>0
          || request.description()==null || request.description().isBlank() || request.description().length()>240)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_expense");
    }
    /** A ledger, and for a super admin also what Bro &amp; Bro spent on stock for its own menu there. An operator never sees that. */
    public static final String OWN="(operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) OR (category='STOCK' AND operator_id IS NULL AND CAST(? AS BOOLEAN)))";
    public static boolean superAdmin(Authentication auth){return auth.getAuthorities()!=null&&auth.getAuthorities().stream().anyMatch(a->"ROLE_SUPER_ADMIN".equals(a.getAuthority()));}
    @GetMapping
    public Map<String,Object> list(Authentication auth,@RequestParam Long locationId,@RequestParam LocalDate from,@RequestParam LocalDate to) {
        validateRange(from,to); Scope s=scope(auth,locationId);
        var summary=jdbc.queryForList("""
            SELECT category,sum(amount) AS amount,count(*) AS count FROM food_court_operating_expense
            WHERE location_id=? AND """+OWN+"""
              AND expense_date BETWEEN ? AND ? AND voided_at IS NULL GROUP BY category ORDER BY category
            """,locationId,s.operatorId(),superAdmin(auth),from,to);
        var rows=jdbc.queryForList("""
            SELECT id,expense_date AS "expenseDate",category,amount,description,created_at AS "createdAt",
                   voided_at AS "voidedAt",void_reason AS "voidReason",
                   (SELECT b.id FROM expense_bill b WHERE b.expense_id=food_court_operating_expense.id) AS "billId",
                   (SELECT b.page_count FROM expense_bill b WHERE b.expense_id=food_court_operating_expense.id) AS "billPages"
            FROM food_court_operating_expense WHERE location_id=? AND """+OWN+"""
              AND expense_date BETWEEN ? AND ? ORDER BY expense_date DESC,id DESC LIMIT 200
            """,locationId,s.operatorId(),superAdmin(auth),from,to);
        BigDecimal total=summary.stream().map(r->(BigDecimal)r.get("amount")).reduce(BigDecimal.ZERO,BigDecimal::add);
        return Map.of("expenses",rows,"categories",summary,"total",total,"listLimit",200);
    }
    // Contribution estimate, not a settlement, cash balance or statutory P&L.
    @GetMapping("/profitability")
    public Map<String,Object> profitability(Authentication auth,@RequestParam Long locationId,@RequestParam LocalDate from,@RequestParam LocalDate to) {
        validateRange(from,to); Scope s=scope(auth,locationId);
        var sales=jdbc.queryForMap("""
            WITH scoped AS (
                SELECT order_id,eligible_sales,platform_commission,space_commission
                FROM operating_order_commission_review
                WHERE location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
                  AND created_at>=? AND created_at<?
            ), items AS (
                SELECT oi.order_id, sum(oi.quantity * coalesce(oi.cost_price_snapshot,mi.estimated_cost,0)) AS cost,
                    count(*) FILTER (WHERE coalesce(oi.cost_price_snapshot,mi.estimated_cost,0)<=0) AS missing,
                    count(*) FILTER (WHERE oi.cost_price_snapshot IS NULL) AS estimated
                FROM scoped s JOIN order_item oi ON oi.order_id=s.order_id
                LEFT JOIN menu_item mi ON mi.id=oi.item_id
                WHERE s.eligible_sales IS NOT NULL GROUP BY oi.order_id
            )
            SELECT count(*) AS "attributedOrders",count(s.eligible_sales) AS "eligibleOrders",
                   count(*) FILTER (WHERE s.eligible_sales IS NULL) AS "excludedOrders",
                   coalesce(sum(s.eligible_sales),0) AS "eligibleSales",
                   coalesce(sum(round(s.eligible_sales*s.platform_commission/100,2)),0) AS "platformCommission",
                   coalesce(sum(round(s.eligible_sales*s.space_commission/100,2)),0) AS "spaceCommission",
                   coalesce(sum(i.cost),0) AS "estimatedItemCost",
                   coalesce(sum(i.missing),0)+count(*) FILTER(WHERE s.eligible_sales IS NOT NULL AND i.order_id IS NULL) AS "missingCostLines",
                   coalesce(sum(i.estimated),0) AS "estimatedCostLines"
            FROM scoped s LEFT JOIN items i ON i.order_id=s.order_id
            """,locationId,s.operatorId(),from.atStartOfDay(),to.plusDays(1).atStartOfDay());
        var expense=jdbc.queryForMap("""
            SELECT coalesce(sum(amount) FILTER(WHERE category NOT IN ('INGREDIENTS','PACKAGING','COMMISSION','STOCK')),0) AS "recordedOverhead",
                   coalesce(sum(amount) FILTER(WHERE category IN ('INGREDIENTS','PACKAGING','COMMISSION','STOCK')),0) AS "potentiallyOverlappingExpenses"
            FROM food_court_operating_expense
            WHERE location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
              AND expense_date BETWEEN ? AND ? AND voided_at IS NULL
            """,locationId,s.operatorId(),from,to);
        var result=new java.util.LinkedHashMap<String,Object>(sales);
        result.putAll(expense);
        boolean available=((Number)sales.get("eligibleOrders")).longValue()>0 && ((Number)sales.get("missingCostLines")).longValue()==0;
        result.put("estimateAvailable",available);
        result.put("estimatedContribution",available?contribution((BigDecimal)sales.get("eligibleSales"),(BigDecimal)sales.get("estimatedItemCost"),(BigDecimal)sales.get("platformCommission"),(BigDecimal)sales.get("spaceCommission"),(BigDecimal)expense.get("recordedOverhead")):null);
        // An operator is never shown our charges, nor a figure they could be worked out from.
        if(s.operatorId()!=null&&auth.getAuthorities().stream().noneMatch(a->"ROLE_SUPER_ADMIN".equals(a.getAuthority())))
            result.keySet().removeAll(java.util.List.of("platformCommission","spaceCommission","estimatedContribution"));
        return result;
    }
    static BigDecimal contribution(BigDecimal sales,BigDecimal itemCost,BigDecimal platformCommission,BigDecimal spaceCommission,BigDecimal overhead) {
        return sales.subtract(itemCost).subtract(platformCommission).subtract(spaceCommission).subtract(overhead);
    }

    /** Financial reconciliation evidence, not a bank statement or statutory return. */
    @GetMapping("/reconciliation")
    public Map<String,Object> reconciliation(Authentication auth,@RequestParam Long locationId,@RequestParam LocalDate from,@RequestParam LocalDate to) {
        validateRange(from,to); Scope s=scope(auth,locationId);
        var settled=jdbc.queryForMap("""
            WITH drafts AS (
              SELECT * FROM operator_settlement_draft
              WHERE location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
                AND approved_at IS NOT NULL AND voided_at IS NULL AND period_from>=? AND period_to<=?
            ), lines AS (
              SELECT coalesce(sum(l.eligible_sales),0) AS sales,coalesce(sum(l.app_commission),0) AS app,
                coalesce(sum(l.space_commission),0) AS space,count(*) AS orders
              FROM drafts d JOIN operator_settlement_draft_line l ON l.draft_id=d.id AND NOT l.voided
            ), refunds AS (
              SELECT coalesce(sum(r.sales_reversal),0) AS sales,coalesce(sum(r.app_credit),0) AS app,
                coalesce(sum(r.space_credit),0) AS space
              FROM drafts d JOIN operator_refund_adjustment r ON r.applied_draft_id=d.id
            ), amounts AS (
              SELECT count(*) AS drafts,coalesce(sum(approved_gateway_charges),0) AS gateway,
                coalesce(sum(commission_tax),0) AS tax,coalesce(sum(withholding),0) AS withholding,
                coalesce(sum(collection_adjustment),0) AS collection,coalesce(sum(approved_amount),0) AS payable,
                count(*) FILTER(WHERE approved_gateway_charges IS NULL) AS unknown_gateway
              FROM drafts
            )
            SELECT l.sales AS "settledSales",r.sales AS "refundSalesReversal",l.app-r.app AS "netPlatformCommission",
                l.space-r.space AS "netSpaceCommission",l.orders AS "settledOrders",a.drafts AS "approvedStatements",
                a.gateway AS "gatewayFees",a.tax AS "commissionTax",a.withholding AS "withholding",a.collection AS "collectionAdjustment",
                a.payable AS "approvedPayable",a.unknown_gateway AS "unknownGatewayStatements"
            FROM lines l CROSS JOIN refunds r CROSS JOIN amounts a
            """,locationId,s.operatorId(),from,to);
        var costs=jdbc.queryForMap("""
            SELECT coalesce(sum(m.movement_cost) FILTER(WHERE m.movement_type='CONSUMPTION'),0) AS "recordedIngredientConsumption",
              coalesce(sum(m.movement_cost) FILTER(WHERE m.movement_type='WASTAGE'),0) AS "recordedIngredientWastage",
              coalesce(sum(m.movement_cost) FILTER(WHERE m.movement_type='ADJUSTMENT'),0) AS "absoluteStockAdjustments"
            FROM location_ingredient_movement m JOIN location_ingredient i ON i.id=m.ingredient_id
            WHERE i.location_id=? AND i.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
              AND (m.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ? AND ?
            """,locationId,s.operatorId(),from,to);
        var gaps=jdbc.queryForMap("""
            SELECT count(*) FILTER (WHERE d.approved_at IS NULL) AS "unapprovedStatements",
              count(*) FILTER (WHERE d.period_from<? OR d.period_to>?) AS "boundaryStatements"
            FROM operator_settlement_draft d WHERE d.location_id=? AND d.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
              AND d.voided_at IS NULL AND d.period_from<=? AND d.period_to>=?
            """,from,to,locationId,s.operatorId(),to,from);
        var coverage=jdbc.queryForMap("""
            SELECT count(*) AS "unsettledAttributedOrders"
            FROM operating_order_commission_review v WHERE v.location_id=? AND v.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
              AND v.created_at>=? AND v.created_at<? AND v.eligible_sales IS NOT NULL
              AND NOT EXISTS(SELECT 1 FROM operator_settlement_draft_line l JOIN operator_settlement_draft d ON d.id=l.draft_id
                WHERE l.order_id=v.order_id AND NOT l.voided AND d.approved_at IS NOT NULL AND d.voided_at IS NULL AND d.period_from>=? AND d.period_to<=?)
            """,locationId,s.operatorId(),from.atStartOfDay(),to.plusDays(1).atStartOfDay(),from,to);
        var overhead=jdbc.queryForObject("""
            SELECT coalesce(sum(amount),0) FROM food_court_operating_expense
            WHERE location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND expense_date BETWEEN ? AND ?
              AND voided_at IS NULL AND category NOT IN ('INGREDIENTS','PACKAGING','COMMISSION','STOCK')
            """,BigDecimal.class,locationId,s.operatorId(),from,to);
        var result=new java.util.LinkedHashMap<String,Object>(settled);
        result.putAll(costs);result.putAll(gaps);result.putAll(coverage);result.put("recordedOverhead",overhead);
        result.put("netSettledSales",((BigDecimal)settled.get("settledSales")).subtract((BigDecimal)settled.get("refundSalesReversal")));
        return result;
    }
    public record CloseRequest(LocalDate from,LocalDate to,BigDecimal netSales,BigDecimal costOfSales,BigDecimal wastage,
       BigDecimal commissions,BigDecimal gatewayFees,BigDecimal overhead,BigDecimal otherNetExpense,String evidence,boolean reviewed){}
    static BigDecimal closeProfit(CloseRequest r){
        return r.netSales().subtract(r.costOfSales()).subtract(r.wastage()).subtract(r.commissions())
          .subtract(r.gatewayFees()).subtract(r.overhead()).subtract(r.otherNetExpense());
    }
    @PostMapping("/reviewed-close")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,Object> close(Authentication auth,@RequestParam Long locationId,@RequestBody CloseRequest r){
        if(r==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"close_required");
        validateRange(r.from(),r.to());Scope s=scope(auth,locationId);
        if(r.to().isAfter(BusinessTime.today())||!r.reviewed()||r.evidence()==null||r.evidence().isBlank()||r.evidence().length()>500)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"review_and_evidence_required");
        for(BigDecimal value:new BigDecimal[]{r.netSales(),r.costOfSales(),r.wastage(),r.commissions(),r.gatewayFees(),r.overhead(),r.otherNetExpense()})
            if(value==null||value.scale()>2||value.abs().compareTo(new BigDecimal("999999999999.99"))>0)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_close_amount");
        for(BigDecimal value:List.of(r.costOfSales(),r.wastage(),r.commissions(),r.gatewayFees(),r.overhead()))
            if(value.signum()<0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"negative_expense");
        BigDecimal profit=closeProfit(r);
        Long id=jdbc.queryForObject("""
           INSERT INTO location_financial_review(location_id,operator_id,period_from,period_to,net_sales,cost_of_sales,wastage,commissions,gateway_fees,overhead,other_net_expense,profit,evidence,reviewed_by)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id
           """,Long.class,locationId,s.operatorId(),r.from(),r.to(),r.netSales(),r.costOfSales(),r.wastage(),r.commissions(),r.gatewayFees(),r.overhead(),r.otherNetExpense(),profit,r.evidence().trim(),s.userId());
        return Map.of("id",id,"profit",profit);
    }
    @GetMapping("/reviewed-close")
    public List<Map<String,Object>> reviewed(Authentication auth,@RequestParam Long locationId){
        Scope s=scope(auth,locationId);
        return jdbc.queryForList("""
            SELECT id,period_from AS "from",period_to AS "to",net_sales AS "netSales",cost_of_sales AS "costOfSales",
              wastage,commissions,gateway_fees AS "gatewayFees",overhead,other_net_expense AS "otherNetExpense",profit,evidence,created_at AS "createdAt"
            FROM location_financial_review WHERE location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
            ORDER BY id DESC LIMIT 100
            """,locationId,s.operatorId());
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
        if(jdbc.queryForObject("SELECT count(*) FROM food_court_operating_expense WHERE id=? AND category='STOCK'",Integer.class,id)>0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"stock_expense_follows_its_bill");
        if(jdbc.update("""
            UPDATE food_court_operating_expense SET voided_at=now(),voided_by=?,void_reason=?
            WHERE id=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND voided_at IS NULL
            """,s.userId(),request.reason().trim(),id,locationId,s.operatorId())!=1)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND,"expense_not_found");
        // Keeps the bill as evidence, and lets the same bill be uploaded again if it was entered wrongly.
        jdbc.update("UPDATE expense_bill SET status='VOIDED' WHERE expense_id=?",id);
    }
}
