package com.broandbro.qrapp.exclusive;

import com.broandbro.qrapp.controller.ItemPricingController;
import com.broandbro.qrapp.dto.ProductAssignmentRequest;
import com.broandbro.qrapp.dto.ProductLocationSettingsRequest;
import com.broandbro.qrapp.dto.ProductRequest;
import com.broandbro.qrapp.dto.ProductUpdateRequest;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.exception.OtpException;
import com.broandbro.qrapp.expensebill.BillFile;
import com.broandbro.qrapp.mrp.MrpPurchaseService;
import com.broandbro.qrapp.otp.PhoneNumberNormalizer;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.OperatorAccess;
import com.broandbro.qrapp.service.ProductCatalogService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Bro &amp; Bro's own menu at each food court: what it buys, from whom, at what price it sells, and what it still owes. For super admins only. */
@Service
public class ExclusiveMenuService {
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final Map<String, String> GST = Map.of("0", "GST_0", "5", "GST_5_INTRA", "18", "GST_18_INTRA", "40", "GST_40_INTRA");
    private static final Set<String> METHODS = Set.of("UPI", "BANK", "CASH", "CHEQUE");
    private final JdbcTemplate db;
    private final EntityManager em;
    private final UserService users;
    private final LocationAccessService access;
    private final OperatorAccess operators;
    private final ProductCatalogService catalog;
    private final MrpPurchaseService purchases;

    public ExclusiveMenuService(JdbcTemplate db, EntityManager em, UserService users, LocationAccessService access, OperatorAccess operators, ProductCatalogService catalog, MrpPurchaseService purchases) {
        this.db = db; this.em = em; this.users = users; this.access = access; this.operators = operators; this.catalog = catalog; this.purchases = purchases;
    }

    /** `price` empty means the price worked out from the cost and profit. `openingStock` counts only for a product that is new here. */
    public record Item(Long productId, String name, String brand, String pack, String category, String description, Boolean isVeg, Long supplierId, BigDecimal cost, BigDecimal profitPercent,
                       BigDecimal price, BigDecimal printedMrp, BigDecimal sharePercent, BigDecimal gstRate, String hsn, Boolean visible, Long lowStockAt, Long openingStock) {}
    public record Supplier(Long id, String name, String phone, String alternatePhone, String address, String gstin, String upiId, Integer paymentDays) {}
    /** One row of the sheet, as typed. */
    public record SheetRow(int row, String name, String brand, String pack, String category, String veg, String supplier, String phone, String cost, String profit, String share, String gst, String hsn, String printed, String stock) {}
    public record CheckedRow(SheetRow typed, Item item, String supplierName, boolean newSupplier, boolean update, BigDecimal operatorGets, BigDecimal ours, List<String> errors) {}
    public record BillLine(Long productId, Long quantity, BigDecimal amount, LocalDate expiry) {}
    /** `withGst`: the bill charges GST, inside the amounts. `ourGstin`: our GST number is on it, so that GST can be claimed. */
    public record Bill(Long supplierId, String billNumber, LocalDate billDate, LocalDate dueDate, Boolean withGst, Boolean ourGstin, Boolean alreadyInStock, BigDecimal otherAmount, List<BillLine> lines, Payment payment) {}
    public record Payment(Long supplierId, Long billId, BigDecimal amount, LocalDate paidOn, String method, String reference) {}

    static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
    private User boss(Authentication auth, Long location) {
        User user = users.findByPhone(auth.getName()).orElseThrow();
        access.requireSuperAdmin(user);
        access.requireLocationAccess(user, location);
        return user;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> read(Authentication auth, Long location) {
        boss(auth, location);
        var rates = ItemPricingController.rates(db);
        double fee = rates.gatewayFee().doubleValue(), tax = rates.gatewayTax().doubleValue();
        var month = BusinessTime.today().withDayOfMonth(1);
        var items = db.queryForList(SOLD + """
            SELECT p.id AS "productId", p.name, p.brand, nullif(p.variant_identity, 'DEFAULT') AS "pack", p.description, p.is_veg AS "isVeg", p.image_url AS "imageUrl", p.hsn_sac AS "hsn", p.is_active AS "active",
                   coalesce(t.gst_rate, 5) AS "gstRate", lp.category_name AS "category", lp.mrp AS "price", lp.printed_mrp AS "printedMrp", lp.cost_price AS "cost", lp.target_profit_percent AS "profitPercent",
                   lp.operator_share_percent AS "sharePercent", lp.is_visible AS "visible", lp.removed_at IS NOT NULL AS "removed", lp.supplier_id AS "supplierId", v.vendor_name AS "supplierName",
                   i.available_quantity AS "stock", i.low_stock_threshold AS "lowStockAt", coalesce(s.sold, 0) AS "sold", coalesce(s.net - s.cost - s.operator - s.gateway, 0) AS "earned",
                   (SELECT count(*) FROM location_product o WHERE o.product_id = p.id AND o.location_id <> lp.location_id) AS "elsewhere"
            FROM location_product lp JOIN product_master p ON p.id = lp.product_id LEFT JOIN tax_profile t ON t.id = p.tax_profile_id LEFT JOIN vendor v ON v.id = lp.supplier_id
            LEFT JOIN product_inventory i ON i.location_product_id = lp.id LEFT JOIN sold s ON s.assignment = lp.id
            WHERE lp.location_id = ? AND lp.exclusive ORDER BY lower(coalesce(lp.category_name, '')), lower(p.name), p.id
            """, rates.gatewayFee(), rates.gatewayTax(), location, month.atStartOfDay(), location);
        for (var item : items) {
            var cost = (BigDecimal) item.get("cost");
            var wanted = (BigDecimal) item.get("profitPercent");
            item.put("suggested", cost.signum() > 0 && wanted != null ? ExclusivePrice.suggest(cost, wanted, (BigDecimal) item.get("gstRate"), (BigDecimal) item.get("printedMrp"), fee, tax) : null);
        }
        var out = new LinkedHashMap<String, Object>();
        out.put("operatorRun", operators.runByOperator(location));
        out.put("operatorName", db.queryForList("SELECT o.legal_name FROM location_operating_model_revision r LEFT JOIN food_court_operator o ON o.id = r.operator_id WHERE r.location_id = ? ORDER BY r.id DESC LIMIT 1", String.class, location).stream().filter(Objects::nonNull).findFirst().orElse(null));
        out.put("gatewayFee", rates.gatewayFee());
        out.put("gatewayTax", rates.gatewayTax());
        out.put("companyGstin", purchases.companyGstin());
        out.put("categories", db.queryForList("SELECT DISTINCT category_name FROM location_product WHERE location_id = ? AND nullif(trim(category_name), '') IS NOT NULL ORDER BY category_name", String.class, location));
        out.put("items", items);
        out.put("month", db.queryForMap(SOLD + """
            SELECT coalesce(sum(sold), 0) AS "sold", coalesce(sum(sales), 0) AS "sales", coalesce(sum(sales - net), 0) AS "gst", coalesce(sum(cost), 0) AS "cost", coalesce(sum(operator), 0) AS "operator",
                   coalesce(sum(gateway), 0) AS "gateway", coalesce(sum(net - cost - operator - gateway), 0) AS "ours" FROM sold
            """, rates.gatewayFee(), rates.gatewayTax(), location, month.atStartOfDay()));
        out.put("suppliers", suppliers(location));
        out.put("bills", bills(location));
        out.put("payments", db.queryForList("""
            SELECT y.id, y.supplier_id AS "supplierId", v.vendor_name AS "supplierName", y.amount, y.paid_on::text AS "paidOn", y.method, y.reference, y.voided_at IS NOT NULL AS "undone",
                   (SELECT string_agg(r.invoice_number, ', ' ORDER BY r.id) FROM supplier_payment_part x JOIN mrp_purchase_receipt r ON r.id = x.receipt_id WHERE x.payment_id = y.id) AS "bills"
            FROM supplier_payment y JOIN vendor v ON v.id = y.supplier_id WHERE y.location_id = ? ORDER BY y.paid_on DESC, y.id DESC LIMIT 200
            """, location));
        out.put("others", db.queryForList("SELECT l.id, l.name, count(*) AS \"items\" FROM location_product lp JOIN locations l ON l.id = lp.location_id WHERE lp.exclusive AND lp.removed_at IS NULL AND l.is_active AND l.id <> ? GROUP BY l.id, l.name ORDER BY l.name", location));
        return out;
    }

    /** Paid, finished sales since a day, by product. The cost is that of the packs sold, from their bills, and today's cost for packs without one. */
    private static final String SOLD = """
        WITH sold AS (
          SELECT lp.id AS assignment, sum(oi.quantity) AS sold, sum(oi.total_customer_price) AS sales,
                 sum(coalesce(oi.taxable_amount, round(oi.total_customer_price / (1 + coalesce(t.gst_rate, 5) / 100), 2))) AS net,
                 sum(coalesce(b.cost, 0) + (oi.quantity - coalesce(b.packs, 0)) * lp.cost_price) AS cost,
                 sum(coalesce(c.unit_amount, 0) * oi.quantity) AS operator,
                 sum(CASE WHEN o.payment_method IN ('RAZORPAY', 'PHONEPE') THEN round(oi.total_customer_price * ? / 100 * (1 + ? / 100), 2) ELSE 0 END) AS gateway
          FROM orders o JOIN order_item oi ON oi.order_id = o.id JOIN menu_item m ON m.id = oi.item_id
          JOIN location_product lp ON lp.product_id = m.product_id AND lp.location_id = o.location_id AND lp.exclusive
          JOIN product_master p ON p.id = lp.product_id LEFT JOIN tax_profile t ON t.id = p.tax_profile_id
          LEFT JOIN operator_product_credit c ON c.order_item_id = oi.id
          LEFT JOIN LATERAL (SELECT sum(a.quantity) AS packs, sum((k.gross_cost - CASE WHEN k.itc_status = 'INELIGIBLE' THEN 0 ELSE k.input_tax END) * a.quantity / k.quantity) AS cost
                             FROM mrp_sale_batch a JOIN mrp_purchase_batch k ON k.id = a.batch_id WHERE a.order_item_id = oi.id) b ON true
          WHERE o.location_id = ? AND o.created_at >= ? AND m.product_type = 'RETAIL_PRODUCT' AND o.status IN ('COMPLETED', 'DELIVERED') AND upper(o.payment_status) = 'PAID'
            AND coalesce(o.refund_amount, 0) = 0 AND NOT EXISTS (SELECT 1 FROM order_refunds f WHERE f.order_id = o.id)
          GROUP BY lp.id
        )
        """;

    private List<Map<String, Object>> suppliers(Long location) {
        return db.queryForList("""
            WITH due AS (
              SELECT r.supplier_id, count(*) AS bills, sum(r.invoice_total) AS billed, sum(coalesce(x.paid, 0)) AS paid,
                     sum(CASE WHEN r.due_date < ? THEN r.invoice_total - coalesce(x.paid, 0) ELSE 0 END) AS overdue,
                     min(r.due_date) FILTER (WHERE r.invoice_total > coalesce(x.paid, 0)) AS next_due
              FROM mrp_purchase_receipt r LEFT JOIN LATERAL (SELECT sum(z.amount) AS paid FROM supplier_payment_part z JOIN supplier_payment y ON y.id = z.payment_id AND y.voided_at IS NULL WHERE z.receipt_id = r.id) x ON true
              WHERE r.location_id = ? AND r.supplier_id IS NOT NULL AND r.cancelled_at IS NULL GROUP BY r.supplier_id
            )
            SELECT v.id, v.vendor_name AS "name", v.phone_number AS "phone", v.alternate_phone_number AS "alternatePhone", v.address, v.gstin, v.upi_id AS "upiId", v.payment_days AS "paymentDays",
                   coalesce(d.bills, 0) AS "bills", coalesce(d.billed, 0) AS "billed", coalesce(d.paid, 0) AS "paid", coalesce(d.billed - d.paid, 0) AS "due", coalesce(d.overdue, 0) AS "overdue", d.next_due::text AS "nextDue",
                   (SELECT count(*) FROM location_product lp WHERE lp.location_id = l.location_id AND lp.supplier_id = v.id AND lp.exclusive AND lp.removed_at IS NULL) AS "items",
                   (SELECT string_agg(DISTINCT p.brand, ', ') FROM location_product lp JOIN product_master p ON p.id = lp.product_id WHERE lp.location_id = l.location_id AND lp.supplier_id = v.id AND lp.exclusive AND lp.removed_at IS NULL) AS "brands"
            FROM vendor_location l JOIN vendor v ON v.id = l.vendor_id LEFT JOIN due d ON d.supplier_id = v.id
            WHERE l.location_id = ? AND l.is_active ORDER BY coalesce(d.billed - d.paid, 0) DESC, lower(v.vendor_name)
            """, BusinessTime.today(), location, location);
    }
    private List<Map<String, Object>> bills(Long location) {
        return db.queryForList("""
            SELECT r.id, r.supplier_id AS "supplierId", r.supplier AS "supplierName", r.invoice_number AS "billNumber", r.invoice_date::text AS "billDate", r.due_date::text AS "dueDate", r.invoice_total AS "total", r.other_amount AS "other",
                   r.file_name AS "fileName", coalesce(x.paid, 0) AS "paid", coalesce(k.packs, 0) AS "packs", coalesce(k.untouched, false) AS "untouched", k.names AS "items"
            FROM mrp_purchase_receipt r
            LEFT JOIN LATERAL (SELECT sum(z.amount) AS paid FROM supplier_payment_part z JOIN supplier_payment y ON y.id = z.payment_id AND y.voided_at IS NULL WHERE z.receipt_id = r.id) x ON true
            LEFT JOIN LATERAL (SELECT sum(b.quantity) AS packs, bool_and(b.remaining = b.quantity) AS untouched, string_agg(p.name || ' × ' || b.quantity, ', ' ORDER BY b.id) AS names
                               FROM mrp_purchase_batch b JOIN location_product lp ON lp.id = b.location_product_id JOIN product_master p ON p.id = lp.product_id WHERE b.receipt_id = r.id) k ON true
            WHERE r.location_id = ? AND r.supplier_id IS NOT NULL AND r.cancelled_at IS NULL ORDER BY r.invoice_date DESC, r.id DESC LIMIT 200
            """, location);
    }

    // ---- Items

    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public Map<String, Object> save(Authentication auth, Long location, Item item) {
        boss(auth, location);
        return Map.of("productId", store(auth, location, item, false));
    }

    private static String clean(String text) { return text == null || text.isBlank() ? null : text.trim().replaceAll("\\s+", " "); }
    private static BigDecimal amount(BigDecimal value, String what) {
        if (value == null || value.signum() <= 0 || value.compareTo(new BigDecimal("1000000")) > 0) throw bad(what);
        return value.setScale(2, RoundingMode.HALF_UP);
    }
    private static BigDecimal percent(BigDecimal value, int max, String what) {
        if (value == null || value.signum() < 0 || value.compareTo(BigDecimal.valueOf(max)) > 0) throw bad(what);
        if (value.signum() > 0 && value.compareTo(BigDecimal.ONE) < 0) throw bad(what + " Type 50 for 50%, not 0.5.");
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    /** Checks an item and works out its price. The messages are shown as they are. */
    private Item check(Item item, boolean shared) {
        if (item == null) throw bad("Enter the item.");
        String name = clean(item.name()), brand = clean(item.brand()), pack = clean(item.pack()), category = clean(item.category()), hsn = item.hsn() == null ? "" : item.hsn().replaceAll("\\s", "");
        if (name == null || name.length() > 200) throw bad("Enter the item's name.");
        if (category == null || category.length() > 80) throw bad("Choose a category.");
        if (brand != null && brand.length() > 120 || pack != null && pack.length() > 120) throw bad("Use up to 120 letters for the brand and the pack size.");
        BigDecimal cost = amount(item.cost(), "Enter what one costs you."), profit = percent(item.profitPercent(), 1000, "Enter the profit you want, from 0 to 1000%.");
        BigDecimal rate = item.gstRate() == null ? BigDecimal.valueOf(5) : item.gstRate().stripTrailingZeros();
        if (!GST.containsKey(rate.toPlainString())) throw bad("GST can be 0, 5, 18 or 40%.");
        if (!hsn.isEmpty() && !hsn.matches("[0-9]{4}([0-9]{2}){0,2}")) throw bad("HSN has 4, 6 or 8 digits.");
        BigDecimal printed = item.printedMrp() == null ? null : amount(item.printedMrp(), "Check the price printed on the pack.");
        var rates = ItemPricingController.rates(db);
        BigDecimal price = item.price() == null ? ExclusivePrice.suggest(cost, profit, rate, printed, rates.gatewayFee().doubleValue(), rates.gatewayTax().doubleValue()) : amount(item.price(), "Check the selling price.");
        if (price == null) throw bad("No price can cover this cost and profit.");
        if (printed != null && price.compareTo(printed) > 0) throw bad("The selling price can't be above the ₹" + printed.stripTrailingZeros().toPlainString() + " printed on the pack.");
        if (item.openingStock() != null && (item.openingStock() < 0 || item.openingStock() > 1_000_000) || item.lowStockAt() != null && (item.lowStockAt() < 0 || item.lowStockAt() > 1_000_000)) throw bad("Stock must be a whole number.");
        BigDecimal share = !shared || item.sharePercent() == null ? null : percent(item.sharePercent(), 100, "The operator's share is from 0 to 100%.");
        return new Item(item.productId(), name, brand, pack, category, clean(item.description()), item.isVeg() == null || item.isVeg(), item.supplierId(), cost, profit, price, printed, share, rate, hsn.isEmpty() ? null : hsn,
                item.visible() == null || item.visible(), item.lowStockAt(), item.openingStock());
    }

    /** `replace`: an item with the same name, brand and pack is updated. Otherwise it is refused, so that nothing is changed by mistake. */
    private Long store(Authentication auth, Long location, Item typed, boolean replace) {
        boolean shared = operators.runByOperator(location);
        Item item = check(typed, shared);
        if (item.supplierId() != null && db.queryForObject("SELECT count(*) FROM vendor_location WHERE vendor_id = ? AND location_id = ? AND is_active", Integer.class, item.supplierId(), location) == 0) throw bad("Choose a supplier of this food court.");
        Long tax = db.queryForList("SELECT id FROM tax_profile WHERE code = ? AND active", Long.class, GST.get(item.gstRate().toPlainString())).stream().findFirst().orElseThrow(() -> bad("This GST rate isn't set up."));
        var found = item.productId() != null
                ? db.queryForList("SELECT p.id, p.description, p.hsn_sac, p.tax_profile_id, lp.exclusive, lp.removed_at, lp.operator_share_percent, lp.id AS assignment, i.low_stock_threshold FROM product_master p JOIN location_product lp ON lp.product_id = p.id AND lp.location_id = ? LEFT JOIN product_inventory i ON i.location_product_id = lp.id WHERE p.id = ?", location, item.productId())
                : match(location, item);
        if (item.productId() != null && found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This item is no longer here.");
        Long product;
        if (found.isEmpty()) {
            var request = new ProductRequest();
            request.setName(item.name()); request.setBrand(item.brand()); request.setVariantIdentity(item.pack()); request.setCategoryName(item.category()); request.setDescription(item.description());
            request.setMrp(item.price()); request.setCostPrice(item.cost()); request.setTaxProfileId(tax); request.setHsnSac(item.hsn()); request.setIsVeg(item.isVeg()); request.setLocationId(location);
            request.setVisible(item.visible()); request.setOperatorSharePercent(item.sharePercent()); request.setInitialStock(item.openingStock() == null ? 0 : item.openingStock()); request.setLowStockThreshold(item.lowStockAt() == null ? 5 : item.lowStockAt());
            product = catalog.create(request, auth).getId();
        } else {
            var row = found.get(0);
            product = ((Number) row.get("id")).longValue();
            if (row.get("assignment") == null) { // Known at another food court: the same product, with its own price and stock here.
                var request = new ProductAssignmentRequest();
                request.setLocationId(location); request.setMrp(item.price()); request.setCostPrice(item.cost()); request.setCategoryName(item.category()); request.setVisible(item.visible()); request.setAvailable(true);
                request.setOperatorSharePercent(item.sharePercent()); request.setInitialStock(item.openingStock() == null ? 0 : item.openingStock()); request.setLowStockThreshold(item.lowStockAt() == null ? 5 : item.lowStockAt());
                if (row.get("tax_profile_id") == null) db.update("UPDATE product_master SET tax_profile_id = ? WHERE id = ?", tax, product);
                catalog.assign(product, request, auth);
            } else {
                if (item.productId() == null && !replace && Boolean.TRUE.equals(row.get("exclusive")) && row.get("removed_at") == null) throw conflict(item.name() + " is already on this menu. Open it to change it.");
                boolean undecided = shared && item.sharePercent() == null && row.get("operator_share_percent") == null;
                var request = new ProductUpdateRequest();
                request.setName(item.name()); request.setBrand(item.brand()); request.setVariantIdentity(item.pack()); request.setCategoryName(item.category());
                request.setDescription(item.productId() == null && item.description() == null ? (String) row.get("description") : item.description());
                request.setHsnSac(item.productId() == null && item.hsn() == null ? (String) row.get("hsn_sac") : item.hsn());
                request.setMrp(item.price()); request.setCostPrice(item.cost()); request.setTaxProfileId(tax); request.setIsVeg(item.isVeg()); request.setLocationId(location);
                request.setVisible(item.visible() && !undecided); request.setAvailable(true); request.setOperatorSharePercent(item.sharePercent());
                request.setLowStockThreshold(item.lowStockAt() != null ? item.lowStockAt() : row.get("low_stock_threshold") == null ? 5L : ((Number) row.get("low_stock_threshold")).longValue());
                catalog.update(product, request, auth);
            }
        }
        em.flush(); // The catalogue saves through Hibernate; these columns are ours alone.
        db.update("UPDATE location_product SET exclusive = true, removed_at = NULL, supplier_id = ?, target_profit_percent = ?, printed_mrp = ? WHERE product_id = ? AND location_id = ?", item.supplierId(), item.profitPercent(), item.printedMrp(), product, location);
        return product;
    }
    private List<Map<String, Object>> match(Long location, Item item) {
        return db.queryForList("""
            SELECT p.id, p.description, p.hsn_sac, p.tax_profile_id, lp.exclusive, lp.removed_at, lp.operator_share_percent, lp.id AS assignment, i.low_stock_threshold
            FROM product_master p LEFT JOIN location_product lp ON lp.product_id = p.id AND lp.location_id = ? LEFT JOIN product_inventory i ON i.location_product_id = lp.id
            WHERE p.is_active AND lower(p.name) = lower(?) AND lower(coalesce(p.brand, '')) = lower(?) AND upper(p.variant_identity) = upper(?) ORDER BY (lp.id IS NOT NULL) DESC, p.id LIMIT 1
            """, location, item.name(), item.brand() == null ? "" : item.brand(), item.pack() == null ? "DEFAULT" : item.pack());
    }

    /** Shows, hides, removes or puts back an item. Its stock, bills and past sales stay. */
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public void show(Authentication auth, Long location, Long product, Boolean visible, Boolean removed) {
        boss(auth, location);
        if (db.queryForObject("SELECT count(*) FROM location_product WHERE product_id = ? AND location_id = ? AND exclusive", Integer.class, product, location) == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This item is no longer here.");
        if (Boolean.TRUE.equals(removed)) visible = false;
        if (visible != null) {
            var request = new ProductLocationSettingsRequest();
            request.setVisible(visible);
            catalog.updateLocationSettings(product, location, request, auth);
            em.flush();
        }
        if (removed != null) db.update("UPDATE location_product SET removed_at = CASE WHEN ? THEN now() END WHERE product_id = ? AND location_id = ?", removed, product, location);
        else if (Boolean.TRUE.equals(visible)) db.update("UPDATE location_product SET removed_at = NULL WHERE product_id = ? AND location_id = ?", product, location);
    }

    /** The same items at another food court, hidden until someone checks them. Items already there are left alone. */
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public Map<String, Object> copy(Authentication auth, Long location, Long from) {
        boss(auth, location);
        boss(auth, from);
        if (location.equals(from)) throw bad("Choose another food court.");
        int added = 0, skipped = 0;
        for (var row : db.queryForList("""
            SELECT p.id, p.name, p.brand, p.variant_identity, p.description, p.is_veg, p.hsn_sac, coalesce(t.gst_rate, 5) AS gst, lp.* FROM location_product lp JOIN product_master p ON p.id = lp.product_id LEFT JOIN tax_profile t ON t.id = p.tax_profile_id
            WHERE lp.location_id = ? AND lp.exclusive AND lp.removed_at IS NULL AND p.is_active AND lp.cost_price > 0 ORDER BY lp.id
            """, from)) {
            if (db.queryForObject("SELECT count(*) FROM location_product WHERE product_id = ? AND location_id = ?", Integer.class, row.get("product_id"), location) > 0) { skipped++; continue; }
            Long supplier = row.get("supplier_id") == null ? null : ((Number) row.get("supplier_id")).longValue();
            if (supplier != null) link(supplier, location);
            store(auth, location, new Item(null, (String) row.get("name"), (String) row.get("brand"), "DEFAULT".equals(row.get("variant_identity")) ? null : (String) row.get("variant_identity"), row.get("category_name") == null ? "Exclusive" : (String) row.get("category_name"), null, (Boolean) row.get("is_veg"), supplier,
                    (BigDecimal) row.get("cost_price"), row.get("target_profit_percent") == null ? BigDecimal.ZERO : (BigDecimal) row.get("target_profit_percent"), (BigDecimal) row.get("mrp"), (BigDecimal) row.get("printed_mrp"), (BigDecimal) row.get("operator_share_percent"), (BigDecimal) row.get("gst"), (String) row.get("hsn_sac"), false, null, 0L), false);
            added++;
        }
        return Map.of("added", added, "skipped", skipped);
    }

    // ---- A whole menu from Excel

    @Transactional(readOnly = true)
    public byte[] template(Authentication auth, Long location) {
        boss(auth, location);
        var rates = ItemPricingController.rates(db);
        return ExclusiveSheet.template(rates.gatewayFee().doubleValue(), rates.gatewayTax().doubleValue());
    }
    @Transactional(readOnly = true)
    public List<CheckedRow> check(Authentication auth, Long location, byte[] file) {
        boss(auth, location);
        return checkRows(location, ExclusiveSheet.read(file).stream().map(l -> new SheetRow(l.row(), l.name(), l.brand(), l.pack(), l.category(), l.veg(), l.supplier(), l.phone(), l.cost(), l.profit(), l.share(), l.gst(), l.hsn(), l.printed(), l.stock())).toList());
    }
    private List<CheckedRow> checkRows(Long location, List<SheetRow> rows) {
        if (rows == null || rows.size() > 500) throw bad("Upload up to 500 items at a time.");
        boolean shared = operators.runByOperator(location);
        var rates = ItemPricingController.rates(db);
        var known = db.queryForList("SELECT v.id, v.vendor_name, v.phone_number, l.id IS NOT NULL AS here FROM vendor v LEFT JOIN vendor_location l ON l.vendor_id = v.id AND l.location_id = ?", location);
        var newcomers = new HashMap<String, String>(); // name to phone: the phone is needed once per new supplier.
        for (SheetRow row : rows) { String phone = phone(row.phone()), name = clean(row.supplier()); if (phone != null && name != null) newcomers.putIfAbsent(name.toLowerCase(Locale.ROOT), phone); }
        var seen = new HashSet<String>();
        var out = new ArrayList<CheckedRow>();
        for (SheetRow row : rows) {
            var errors = new ArrayList<String>();
            String supplierName = clean(row.supplier()), phone = phone(row.phone());
            if (clean(row.phone()) != null && phone == null) errors.add("The supplier's phone needs 10 digits.");
            if (phone == null && supplierName != null) phone = newcomers.get(supplierName.toLowerCase(Locale.ROOT));
            Map<String, Object> supplier = null;
            for (var one : known) if (phone != null ? phone.equals(one.get("phone_number")) : supplierName != null && Boolean.TRUE.equals(one.get("here")) && supplierName.equalsIgnoreCase((String) one.get("vendor_name"))) { supplier = one; break; }
            if (supplierName == null && supplier == null) errors.add("Enter the supplier.");
            else if (supplier == null && phone == null) errors.add("Add the phone of " + supplierName + ". They are new here.");
            Boolean veg = row.veg() == null || row.veg().isBlank() || row.veg().trim().matches("(?i)y|yes|veg") ? Boolean.TRUE : row.veg().trim().matches("(?i)n|no|non-?veg") ? Boolean.FALSE : null;
            if (veg == null) errors.add("Veg is YES or NO.");
            BigDecimal stock = number(row.stock(), "Stock now", errors);
            if (stock != null && stock.stripTrailingZeros().scale() > 0) { errors.add("Stock now must be a whole number."); stock = null; }
            var item = new Item(null, row.name(), row.brand(), row.pack(), row.category(), null, veg, null, number(row.cost(), "Cost", errors), number(row.profit(), "Profit", errors), null, number(row.printed(), "The printed price", errors),
                    number(row.share(), "The operator's share", errors), number(row.gst(), "GST", errors), row.hsn(), true, null, stock == null ? null : stock.longValue());
            boolean update = false;
            BigDecimal gets = null, ours = null;
            if (errors.stream().noneMatch(e -> e.endsWith("isn't a number."))) try {
                item = check(item, shared);
                var split = ExclusivePrice.of(item.price(), item.cost(), item.gstRate(), item.sharePercent(), rates.gatewayFee().doubleValue(), rates.gatewayTax().doubleValue());
                gets = split.operator(); ours = split.ours();
                if (ours.signum() < 0) errors.add("You would lose ₹" + ours.negate().toPlainString() + " on each one. Raise the profit or lower the operator's share. A printed price also limits what you can charge.");
                var found = match(location, item);
                update = !found.isEmpty() && found.get(0).get("assignment") != null;
                if (!seen.add((item.name() + "|" + item.brand() + "|" + item.pack()).toLowerCase(Locale.ROOT))) errors.add("This item is in the sheet twice.");
            } catch (ResponseStatusException e) { errors.add(e.getReason()); }
            out.add(new CheckedRow(row, item, supplier != null ? (String) supplier.get("vendor_name") : supplierName, supplier == null, update, gets, ours, errors));
        }
        return out;
    }
    private static String phone(String raw) { try { return raw == null || raw.isBlank() ? null : PhoneNumberNormalizer.normalize(raw); } catch (OtpException e) { return null; } }
    private static BigDecimal number(String raw, String what, List<String> errors) {
        if (raw == null || raw.isBlank()) return null;
        try { return new BigDecimal(raw.replaceAll("[₹,%\\s]", "")); } catch (NumberFormatException e) { errors.add(what + " isn't a number."); return null; }
    }
    /** All or nothing. The rows are checked again, because they come back from the browser. */
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public Map<String, Object> saveRows(Authentication auth, Long location, List<SheetRow> rows) {
        boss(auth, location);
        var checked = checkRows(location, rows);
        if (checked.isEmpty()) throw bad("The sheet is empty.");
        if (checked.stream().anyMatch(row -> !row.errors().isEmpty())) throw conflict("Something changed since the sheet was checked. Choose the sheet again.");
        int added = 0, updated = 0;
        for (var row : checked) {
            String phone = phone(row.typed().phone());
            if (phone == null) for (var other : checked) if (phone(other.typed().phone()) != null && clean(row.typed().supplier()) != null && clean(row.typed().supplier()).equalsIgnoreCase(clean(other.typed().supplier()))) { phone = phone(other.typed().phone()); break; }
            Long supplier = phone == null
                    ? db.queryForObject("SELECT v.id FROM vendor v JOIN vendor_location l ON l.vendor_id = v.id AND l.location_id = ? WHERE lower(v.vendor_name) = lower(?) ORDER BY v.id LIMIT 1", Long.class, location, clean(row.typed().supplier()))
                    : supplier(phone, row.supplierName());
            link(supplier, location);
            Item i = row.item();
            store(auth, location, new Item(null, i.name(), i.brand(), i.pack(), i.category(), null, i.isVeg(), supplier, i.cost(), i.profitPercent(), i.price(), i.printedMrp(), i.sharePercent(), i.gstRate(), i.hsn(), true, null, i.openingStock()), true);
            if (row.update()) updated++; else added++;
        }
        return Map.of("added", added, "updated", updated);
    }

    // ---- Suppliers

    private Long supplier(String phone, String name) {
        return db.queryForList("SELECT id FROM vendor WHERE phone_number = ?", Long.class, phone).stream().findFirst()
                .orElseGet(() -> db.queryForObject("INSERT INTO vendor (vendor_name, phone_number, created_at, updated_at, version) VALUES (?, ?, now(), now(), 0) RETURNING id", Long.class, name, phone));
    }
    /** A supplier we bring in is ours alone. One that the food court already used stays theirs too. */
    private void link(Long supplier, Long location) { db.update("INSERT INTO vendor_location (vendor_id, location_id, is_active, bro_only) VALUES (?, ?, true, true) ON CONFLICT (vendor_id, location_id) DO UPDATE SET is_active = true", supplier, location); }

    @Transactional
    public Map<String, Object> saveSupplier(Authentication auth, Long location, Supplier s) {
        boss(auth, location);
        String name = s == null ? null : clean(s.name()), phone = s == null ? null : phone(s.phone()), gstin = s == null || clean(s.gstin()) == null ? null : s.gstin().trim().toUpperCase(Locale.ROOT), upi = s == null ? null : clean(s.upiId());
        if (name == null || name.length() > 120) throw bad("Enter the supplier's name.");
        if (phone == null) throw bad("Enter a 10-digit phone number.");
        if (gstin != null && !gstin.matches("[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]")) throw bad("The GST number needs 15 letters and numbers.");
        if (upi != null && !upi.matches("[A-Za-z0-9._-]{2,60}@[A-Za-z0-9]{2,19}")) throw bad("A UPI ID looks like name@bank.");
        if (s.paymentDays() != null && (s.paymentDays() < 0 || s.paymentDays() > 180)) throw bad("Payment days are from 0 to 180.");
        Long id = s.id();
        if (id == null) id = supplier(phone, name);
        else {
            if (db.queryForObject("SELECT count(*) FROM vendor_location WHERE vendor_id = ? AND location_id = ?", Integer.class, id, location) == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This supplier is no longer here.");
            if (db.queryForObject("SELECT count(*) FROM vendor WHERE phone_number = ? AND id <> ?", Integer.class, phone, id) > 0) throw conflict("Another supplier has this phone number.");
        }
        db.update("UPDATE vendor SET vendor_name = ?, phone_number = ?, alternate_phone_number = ?, address = ?, gstin = ?, upi_id = ?, payment_days = ?, updated_at = now(), version = coalesce(version, 0) + 1 WHERE id = ?", name, phone, clean(s.alternatePhone()), clean(s.address()), gstin, upi, s.paymentDays(), id);
        link(id, location);
        return Map.of("id", id);
    }

    // ---- Stock bills and what we owe

    /** The packs go into stock at their real cost, the bill becomes an expense, and what isn't paid now is owed to the supplier. */
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public Map<String, Object> receive(Authentication auth, Long location, Bill bill, BillFile file) {
        User user = boss(auth, location);
        if (bill == null || bill.lines() == null || bill.lines().isEmpty()) throw bad("Add what you bought.");
        if (bill.billDate() == null || bill.billDate().isAfter(BusinessTime.today())) throw bad("Check the bill's date.");
        if (bill.dueDate() != null && bill.dueDate().isBefore(bill.billDate())) throw bad("The payment date can't be before the bill's date.");
        var suppliers = db.queryForList("SELECT v.vendor_name, v.gstin, v.payment_days FROM vendor v JOIN vendor_location l ON l.vendor_id = v.id AND l.location_id = ? WHERE v.id = ?", location, bill.supplierId());
        if (suppliers.isEmpty()) throw bad("Choose the supplier.");
        var supplier = suppliers.get(0);
        boolean gst = Boolean.TRUE.equals(bill.withGst());
        if (gst && supplier.get("gstin") == null) throw bad("Add the supplier's GST number first, or say that this bill has no GST.");
        var lines = new ArrayList<MrpPurchaseService.Line>();
        BigDecimal total = BigDecimal.ZERO;
        var once = new HashSet<Long>();
        for (var line : bill.lines()) {
            var product = line.productId() == null ? List.<Map<String, Object>>of() : db.queryForList("SELECT p.name, p.hsn_sac, coalesce(t.gst_rate, 5) AS rate FROM location_product lp JOIN product_master p ON p.id = lp.product_id LEFT JOIN tax_profile t ON t.id = p.tax_profile_id WHERE lp.location_id = ? AND p.id = ? AND lp.exclusive", location, line.productId());
            if (product.isEmpty()) throw bad("Choose the item on each line.");
            String name = (String) product.get(0).get("name"), hsn = (String) product.get(0).get("hsn_sac");
            if (!once.add(line.productId())) throw bad(name + " is on this bill twice. Put it on one line.");
            if (line.quantity() == null || line.quantity() < 1 || line.quantity() > 1_000_000) throw bad("Enter how many " + name + " you bought.");
            if (line.expiry() != null && line.expiry().isBefore(BusinessTime.today())) throw bad(name + " has already expired. Check the date.");
            BigDecimal paid = amount(line.amount(), "Enter what you paid for " + name + "."), rate = (BigDecimal) product.get(0).get("rate");
            BigDecimal tax = gst ? paid.subtract(paid.divide(BigDecimal.ONE.add(rate.divide(HUNDRED)), 2, RoundingMode.HALF_UP)) : BigDecimal.ZERO;
            if (tax.signum() > 0 && (hsn == null || !hsn.matches("[0-9]{4,8}"))) throw bad("Add the HSN code of " + name + " first. It's on the bill.");
            lines.add(new MrpPurchaseService.Line(line.productId(), null, line.expiry(), line.quantity(), paid, tax, hsn, null));
            total = total.add(paid);
        }
        BigDecimal other = bill.otherAmount() == null || bill.otherAmount().signum() == 0 ? BigDecimal.ZERO : amount(bill.otherAmount(), "Check the delivery charge.");
        total = total.add(other);
        String name = (String) supplier.get("vendor_name"), number = clean(bill.billNumber()) == null ? "No number " + bill.billDate() + "-" + Long.toString(System.currentTimeMillis() / 1000 % 1_000_000, 36) : clean(bill.billNumber());
        if (number.length() > 80) throw bad("Check the bill's number.");
        var before = new HashMap<Long, BigDecimal>();
        for (var line : bill.lines()) for (var row : db.queryForList("SELECT cost_price FROM location_product WHERE product_id = ? AND location_id = ?", line.productId(), location)) before.put(line.productId(), (BigDecimal) row.get("cost_price"));
        Long id;
        try {
            id = ((Number) purchases.receive(auth, location, new MrpPurchaseService.Receipt(name.length() > 120 ? name.substring(0, 120) : name, (String) supplier.get("gstin"), gst && Boolean.TRUE.equals(bill.ourGstin()) ? purchases.companyGstin() : null, number, bill.billDate(), total, lines, other, BigDecimal.ZERO, Boolean.TRUE.equals(bill.alreadyInStock())), file).get("id")).longValue();
        } catch (ResponseStatusException e) {
            if ("purchase_already_recorded".equals(e.getReason())) throw conflict("This bill is already entered.");
            if ("not_enough_on_shelf".equals(e.getReason())) throw conflict("There are fewer packs in stock than on this bill. Untick “already in stock”.");
            throw e;
        }
        em.flush();
        Integer days = (Integer) supplier.get("payment_days");
        String text = "Exclusive menu stock from " + name + ", bill " + number;
        Long expense = db.queryForObject("INSERT INTO food_court_operating_expense (location_id, operator_id, expense_date, category, amount, description, created_by) VALUES (?, NULL, ?, 'STOCK', ?, ?, ?) RETURNING id", Long.class, location, bill.billDate(), total, text.length() > 240 ? text.substring(0, 240) : text, user.getId());
        db.update("UPDATE mrp_purchase_receipt SET supplier_id = ?, due_date = ?, expense_id = ? WHERE id = ?", bill.supplierId(), bill.dueDate() != null ? bill.dueDate() : days == null ? null : bill.billDate().plusDays(days), expense, id);
        for (var line : bill.lines()) db.update("UPDATE location_product SET supplier_id = coalesce(supplier_id, ?) WHERE product_id = ? AND location_id = ?", bill.supplierId(), line.productId(), location);
        before.forEach((product, cost) -> db.update("UPDATE mrp_purchase_batch SET cost_before = ? WHERE receipt_id = ? AND location_product_id = (SELECT id FROM location_product WHERE product_id = ? AND location_id = ?)", cost, id, product, location));
        if (bill.payment() != null) pay(auth, location, new Payment(bill.supplierId(), id, bill.payment().amount(), bill.payment().paidOn() == null ? bill.billDate() : bill.payment().paidOn(), bill.payment().method(), bill.payment().reference()));
        return Map.of("id", id);
    }
    @Transactional
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public void undoBill(Authentication auth, Long location, Long id) {
        boss(auth, location);
        try { purchases.cancel(auth, location, id); } catch (ResponseStatusException e) {
            throw switch (String.valueOf(e.getReason())) {
                case "purchase_already_paid" -> conflict("Undo its payment first.");
                case "purchase_already_used" -> conflict("Some of these packs are already sold or gone, so the bill can't be undone.");
                case "purchase_not_available" -> conflict("This bill is already undone.");
                default -> e;
            };
        }
        // Each item goes back to what it cost before, unless its cost has changed again since.
        for (var row : db.queryForList("""
                SELECT lp.product_id, b.cost_before FROM mrp_purchase_batch b JOIN location_product lp ON lp.id = b.location_product_id
                WHERE b.receipt_id = ? AND b.cost_before IS NOT NULL AND b.id = (SELECT max(x.id) FROM mrp_purchase_batch x WHERE x.receipt_id = b.receipt_id AND x.location_product_id = b.location_product_id)
                  AND lp.cost_price = round((b.gross_cost - CASE WHEN b.itc_status = 'INELIGIBLE' THEN 0 ELSE b.input_tax END) / b.quantity, 2)
                """, id)) catalog.applyPurchase(((Number) row.get("product_id")).longValue(), location, (BigDecimal) row.get("cost_before"), null, null, auth);
        em.flush();
    }

    /** Settles one bill, or the supplier's oldest bills first. */
    @Transactional
    public Map<String, Object> pay(Authentication auth, Long location, Payment payment) {
        User user = boss(auth, location);
        if (payment == null || payment.supplierId() == null) throw bad("Choose the supplier.");
        BigDecimal left = amount(payment.amount(), "Enter what you paid.");
        if (payment.method() == null || !METHODS.contains(payment.method())) throw bad("Choose how you paid.");
        if (payment.paidOn() == null || payment.paidOn().isAfter(BusinessTime.today())) throw bad("Check the date you paid.");
        String reference = clean(payment.reference());
        if (reference != null && reference.length() > 120) throw bad("Use up to 120 letters for the reference.");
        // Locked before what is owed is read, so that two people can't pay the same bill.
        var open = db.queryForList("SELECT id, invoice_total FROM mrp_purchase_receipt WHERE location_id = ? AND supplier_id = ? AND cancelled_at IS NULL AND (CAST(? AS BIGINT) IS NULL OR id = ?) ORDER BY coalesce(due_date, invoice_date), id FOR UPDATE", location, payment.supplierId(), payment.billId(), payment.billId());
        var parts = new LinkedHashMap<Object, BigDecimal>();
        for (var bill : open) {
            BigDecimal owed = ((BigDecimal) bill.get("invoice_total")).subtract(db.queryForObject("SELECT coalesce(sum(x.amount), 0) FROM supplier_payment_part x JOIN supplier_payment y ON y.id = x.payment_id WHERE x.receipt_id = ? AND y.voided_at IS NULL", BigDecimal.class, bill.get("id")));
            BigDecimal part = owed.min(left);
            if (part.signum() <= 0) continue;
            parts.put(bill.get("id"), part);
            left = left.subtract(part);
        }
        if (left.signum() > 0) throw conflict(parts.isEmpty() ? "Nothing is owed here." : "That's ₹" + left.stripTrailingZeros().toPlainString() + " more than you owe.");
        Long id = db.queryForObject("INSERT INTO supplier_payment (location_id, supplier_id, amount, paid_on, method, reference, created_by) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id", Long.class, location, payment.supplierId(), payment.amount(), payment.paidOn(), payment.method(), reference, user.getId());
        parts.forEach((bill, part) -> db.update("INSERT INTO supplier_payment_part (payment_id, receipt_id, amount) VALUES (?, ?, ?)", id, bill, part));
        return Map.of("id", id);
    }
    @Transactional
    public void undoPayment(Authentication auth, Long location, Long id) {
        User user = boss(auth, location);
        if (db.update("UPDATE supplier_payment SET voided_at = now(), voided_by = ? WHERE id = ? AND location_id = ? AND voided_at IS NULL", user.getId(), id, location) != 1) throw conflict("This payment is already undone.");
    }
}
