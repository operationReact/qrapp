package com.broandbro.qrapp.expensebill;

import com.broandbro.qrapp.controller.LocationOperatingExpenseController;
import com.broandbro.qrapp.controller.MrpGstController;
import com.broandbro.qrapp.dto.ProductInventoryMovementRequest;
import com.broandbro.qrapp.service.ProductCatalogService;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

/** Puts the packed products on an approved bill onto the shelf, once: how many came in and what each one cost. */
@RestController
@RequestMapping("/api/admin/expense-bills")
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN','SUPERUSER')")
@RequiredArgsConstructor
public class BillStockController {
    private final JdbcTemplate db;
    private final ProductCatalogService catalog;

    public record Line(Long productId, Long quantity, BigDecimal cost) {}
    public record Stock(List<Line> lines) {}

    /** The GST number a bill must carry for its GST to be claimed: the operator's, or Bro & Bro's where Bro & Bro buys the stock. */
    @GetMapping("/buyer")
    @Transactional(readOnly = true)
    public Map<String, Object> buyer(Authentication auth, @RequestParam Long locationId) {
        var scope = LocationOperatingExpenseController.scope(db, auth, locationId, false);
        var operator = db.queryForList("""
            SELECT o.legal_name AS "name",o.gstin,r.mrp_seller AS "mrpSeller" FROM location_operating_model_revision r JOIN food_court_operator o ON o.id=r.operator_id
            WHERE r.location_id=? ORDER BY r.id DESC LIMIT 1
            """, locationId);
        boolean company = scope.operatorId() == null || operator.isEmpty() || "COMPANY".equals(operator.get(0).get("mrpSeller"));
        var result = new java.util.HashMap<String, Object>();
        result.put("company", company);
        result.put("name", company ? "Bro & Bro" : operator.get(0).get("name"));
        result.put("gstin", company ? MrpGstController.companyGstin(db) : operator.get(0).get("gstin"));
        return result;
    }

    @PostMapping("/{id}/stock")
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public Map<String, Object> add(Authentication auth, @RequestParam Long locationId, @PathVariable Long id, @RequestBody Stock request) {
        check(request);
        var scope = LocationOperatingExpenseController.scope(db, auth, locationId, true);
        var rows = db.queryForList("""
            SELECT vendor_name,bill_number,stocked_at FROM expense_bill
            WHERE id=? AND location_id=? AND (operator_id IS NULL OR operator_id=CAST(? AS BIGINT)) AND status='APPROVED' AND category='MRP_STOCK' FOR UPDATE
            """, id, locationId, scope.operatorId());
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "bill_not_found");
        if (rows.get(0).get("stocked_at") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "bill_already_in_stock");
        Object number = rows.get(0).get("bill_number"), vendor = rows.get(0).get("vendor_name");
        String reason = "Bought" + (vendor == null ? "" : " from " + vendor) + (number == null ? "" : ", bill " + number);
        for (Line line : request.lines()) {
            // The new cost is saved first, so the movement below copies it to the menu as well.
            if (db.update("UPDATE location_product SET cost_price=?,version=version+1,updated_at=now() WHERE product_id=? AND location_id=?",
                    line.cost(), line.productId(), locationId) != 1) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "product_not_at_location");
            var movement = new ProductInventoryMovementRequest();
            movement.setLocationId(locationId);
            movement.setMovementType("ADD_STOCK");
            movement.setQuantity(line.quantity());
            movement.setReason(reason);
            movement.setReferenceId("BILL-" + id);
            catalog.recordMovement(line.productId(), movement, auth);
        }
        db.update("UPDATE expense_bill SET stocked_at=now() WHERE id=?", id);
        return Map.of("added", request.lines().size());
    }

    static void check(Stock request) {
        var seen = new HashSet<Long>();
        if (request == null || request.lines() == null || request.lines().isEmpty() || request.lines().size() > 100
                || request.lines().stream().anyMatch(l -> l == null || l.productId() == null || !seen.add(l.productId()) || l.quantity() == null
                    || l.quantity() <= 0 || l.quantity() > 100_000 || l.cost() == null || l.cost().signum() <= 0 || l.cost().scale() > 2
                    || l.cost().compareTo(new BigDecimal("1000000")) > 0))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_stock_lines");
    }
}
