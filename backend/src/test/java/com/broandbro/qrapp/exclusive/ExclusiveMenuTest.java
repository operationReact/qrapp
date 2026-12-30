package com.broandbro.qrapp.exclusive;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.dto.*;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.mrp.MrpPurchaseService;
import com.broandbro.qrapp.service.*;
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.persistence.EntityManager;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.util.*;
import java.util.function.Consumer;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

/** Runs on the real tables: every migration, in a database of its own. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ExclusiveMenuTest {
    private static final BigDecimal FIFTY = new BigDecimal("50");
    private final Authentication auth = new UsernamePasswordAuthenticationToken("9", "x");
    private final ProductCatalogService catalog = mock(ProductCatalogService.class);
    private final OperatorAccess operators = mock(OperatorAccess.class);
    private String name;
    private JdbcTemplate root, db;
    private ExclusiveMenuService menu;
    private long place, other, supplier;

    @BeforeAll void database() {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        name = "exclusive_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE DATABASE " + name);
        var source = new DriverManagerDataSource(url.replaceFirst("(//[^/]+/)[^?]*", "$1" + name), "postgres", "queue_test");
        Flyway.configure().dataSource(source).load().migrate();
        db = new JdbcTemplate(source);
        var boss = new User();
        boss.setId(db.queryForObject("INSERT INTO users (phone, password, role) VALUES ('9', 'x', 'SUPER_ADMIN') RETURNING id", Long.class));
        place = db.queryForObject("INSERT INTO locations (code, name) VALUES ('EXCLUSIVE_A', 'A') RETURNING id", Long.class);
        other = db.queryForObject("INSERT INTO locations (code, name) VALUES ('EXCLUSIVE_B', 'B') RETURNING id", Long.class);
        var users = mock(UserService.class);
        when(users.findByPhone("9")).thenReturn(Optional.of(boss));
        when(operators.runByOperator(anyLong())).thenReturn(true);
        catalogue();
        menu = new ExclusiveMenuService(db, mock(EntityManager.class), users, mock(LocationAccessService.class), operators, catalog, new MrpPurchaseService(db, users, mock(LocationAccessService.class), catalog));
        supplier = id(menu.saveSupplier(auth, place, new ExclusiveMenuService.Supplier(null, "Sri Foods", "98765 43210", null, null, "36ABCDE1234F1Z5", "sri@okbank", 15)));
    }
    @AfterAll void drop() { if (root != null) root.execute("DROP DATABASE IF EXISTS " + name + " WITH (FORCE)"); }

    /** The catalogue's own rules have their own tests; here it only writes the rows. */
    private void catalogue() {
        when(catalog.create(any(), any())).thenAnswer(call -> {
            ProductRequest r = call.getArgument(0);
            Long id = db.queryForObject("INSERT INTO product_master (name, brand, variant_identity, tax_profile_id, hsn_sac) VALUES (?, ?, ?, ?, ?) RETURNING id", Long.class, r.getName(), r.getBrand(), r.getVariantIdentity() == null ? "DEFAULT" : r.getVariantIdentity().toUpperCase(), r.getTaxProfileId(), r.getHsnSac());
            place(id, r.getLocationId(), r.getMrp(), r.getCostPrice(), r.getCategoryName(), r.getVisible(), r.getOperatorSharePercent(), r.getInitialStock());
            return ProductResponse.builder().id(id).build();
        });
        when(catalog.assign(anyLong(), any(), any())).thenAnswer(call -> {
            ProductAssignmentRequest r = call.getArgument(1);
            place(call.getArgument(0), r.getLocationId(), r.getMrp(), r.getCostPrice(), r.getCategoryName(), r.getVisible(), r.getOperatorSharePercent(), r.getInitialStock());
            return null;
        });
        when(catalog.update(anyLong(), any(), any())).thenAnswer(call -> {
            ProductUpdateRequest r = call.getArgument(1);
            db.update("UPDATE location_product SET mrp = ?, cost_price = ?, is_visible = ? WHERE product_id = ? AND location_id = ?", r.getMrp(), r.getCostPrice(), r.getVisible(), call.getArgument(0), r.getLocationId());
            return null;
        });
        when(catalog.recordMovement(anyLong(), any(), any())).thenAnswer(call -> {
            ProductInventoryMovementRequest m = call.getArgument(1);
            db.update("UPDATE product_inventory SET available_quantity = available_quantity + ? WHERE location_product_id = (SELECT id FROM location_product WHERE product_id = ? AND location_id = ?)", "REDUCE_STOCK".equals(m.getMovementType()) ? -m.getQuantity() : m.getQuantity(), call.getArgument(0), m.getLocationId());
            return null;
        });
        doAnswer(call -> db.update("UPDATE location_product SET cost_price = ? WHERE product_id = ? AND location_id = ?", call.getArgument(2, BigDecimal.class), call.getArgument(0, Long.class), call.getArgument(1, Long.class))).when(catalog).applyPurchase(anyLong(), anyLong(), any(), any(), any(), any());
    }
    private void place(Long product, Long location, BigDecimal price, BigDecimal cost, String category, Boolean visible, BigDecimal share, Long stock) {
        Long id = db.queryForObject("INSERT INTO location_product (product_id, location_id, mrp, selling_price, cost_price, category_name, is_visible, operator_share_percent) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id", Long.class, product, location, price, price, cost, category, visible, share);
        db.update("INSERT INTO product_inventory (location_product_id, available_quantity) VALUES (?, ?)", id, stock);
        db.update("INSERT INTO menu_item (name, location_id, product_type, product_id, mrp, purchase_cost) VALUES ('x', ?, 'RETAIL_PRODUCT', ?, ?, ?)", location, product, price, cost);
    }
    private static long id(Map<String, Object> saved) { return ((Number) saved.values().iterator().next()).longValue(); }
    private static void money(String expected, Object actual) { assertEquals(0, new BigDecimal(expected).compareTo((BigDecimal) actual), () -> expected + " but was " + actual); }
    private static String refused(org.junit.jupiter.api.function.Executable action) { return assertThrows(ResponseStatusException.class, action).getReason(); }
    private ExclusiveMenuService.Item item(String name, String cost, BigDecimal price, String printed) {
        return new ExclusiveMenuService.Item(null, name, "Amma", "250 g", "Pickles", null, true, supplier, new BigDecimal(cost), FIFTY, price, printed == null ? null : new BigDecimal(printed), new BigDecimal("20"), new BigDecimal("5"), "2001", true, null, 0L);
    }
    @SuppressWarnings("unchecked") private List<Map<String, Object>> list(String what) { return (List<Map<String, Object>>) menu.read(auth, place).get(what); }
    private Map<String, Object> row(String what, Object key, Object value) { return list(what).stream().filter(r -> value.equals(r.get(key))).findFirst().orElseThrow(); }

    @Test void thePriceCoversEverythingAndEveryRupeeIsAccountedFor() {
        long id = id(menu.save(auth, place, item("Mango", "80", null, null)));
        var row = row("items", "productId", id);
        money("130", row.get("price")); // 80 and 50% profit is 120. With 5% GST and the payment charge that is 129.17, so 130.
        money("130", row.get("suggested"));
        var split = ExclusivePrice.of(new BigDecimal("130"), new BigDecimal("80"), new BigDecimal("5"), new BigDecimal("20"), 1.99, 18);
        money("6.19", split.gst()); money("3.06", split.gateway()); money("43.81", split.profit()); money("8.76", split.operator()); money("31.99", split.ours());
        money("8.76", db.queryForObject("SELECT operator_product_share(id) FROM location_product WHERE product_id = ?", BigDecimal.class, id));
        money("130", split.gst().add(split.gateway()).add(split.operator()).add(split.ours()).add(new BigDecimal("80")));

        assertEquals("mango is already on this menu. Open it to change it.", refused(() -> menu.save(auth, place, item("mango", "80", null, null))));
        assertTrue(refused(() -> menu.save(auth, place, item("Lime", "80", new BigDecimal("130"), "120"))).contains("printed on the pack"));
        money("120", row("items", "productId", id(menu.save(auth, place, item("Lime", "80", null, "120")))).get("price"));
        assertEquals("Enter the profit you want, from 0 to 1000%. Type 50 for 50%, not 0.5.", refused(() -> menu.save(auth, place, new ExclusiveMenuService.Item(null, "X", null, null, "Y", null, true, null, FIFTY, new BigDecimal("0.5"), null, null, null, null, null, true, null, null))));

        menu.show(auth, place, id, null, true);
        assertEquals(true, row("items", "productId", id).get("removed"));
        assertEquals(id, id(menu.save(auth, place, item("Mango", "90", null, null))), "Adding it again brings the same item back");
        assertEquals(false, row("items", "productId", id).get("removed"));

        var copied = menu.copy(auth, other, place);
        assertTrue((Integer) copied.get("added") >= 2);
        assertEquals(0, menu.copy(auth, other, place).get("added"));
        assertFalse(db.queryForObject("SELECT bool_or(is_visible) FROM location_product WHERE location_id = ?", Boolean.class, other), "Copies wait to be checked");
        assertTrue(db.queryForObject("SELECT bool_and(bro_only) FROM vendor_location WHERE vendor_id = ?", Boolean.class, supplier));
    }

    @Test void aBillFillsTheShelfBecomesAnExpenseAndIsOwedUntilPaid() {
        long id = id(menu.save(auth, place, item("Tomato", "80", null, null)));
        var today = BusinessTime.today();
        var line = List.of(new ExclusiveMenuService.BillLine(id, 24L, new BigDecimal("2016"), null));
        var first = new ExclusiveMenuService.Bill(supplier, "B-1", today, null, true, false, false, new BigDecimal("84"), line, new ExclusiveMenuService.Payment(null, null, new BigDecimal("100"), null, "UPI", "ref"));
        long bill = id(menu.receive(auth, place, first, null));
        assertEquals("This bill is already entered.", refused(() -> menu.receive(auth, place, first, null)));
        assertEquals(24L, row("items", "productId", id).get("stock"));
        money("84", row("items", "productId", id).get("cost")); // Our GST number isn't on it, so its GST is part of the cost.
        money("2100", db.queryForObject("SELECT e.amount FROM food_court_operating_expense e JOIN mrp_purchase_receipt r ON r.expense_id = e.id WHERE r.id = ? AND e.category = 'STOCK' AND e.operator_id IS NULL AND e.voided_at IS NULL", BigDecimal.class, bill));
        assertEquals(today.plusDays(15).toString(), row("bills", "id", bill).get("dueDate"));

        long second = id(menu.receive(auth, place, new ExclusiveMenuService.Bill(supplier, null, today, null, false, false, false, null, List.of(new ExclusiveMenuService.BillLine(id, 1L, new BigDecimal("80"), null)), null), null));
        money("2080", row("suppliers", "id", supplier).get("due"));
        assertEquals("That's ₹1 more than you owe.", refused(() -> menu.pay(auth, place, new ExclusiveMenuService.Payment(supplier, null, new BigDecimal("2081"), today, "BANK", null))));
        long paid = id(menu.pay(auth, place, new ExclusiveMenuService.Payment(supplier, null, new BigDecimal("2010"), today, "BANK", "N1")));
        money("2100", row("bills", "id", bill).get("paid"));
        money("10", row("bills", "id", second).get("paid"));
        money("70", row("suppliers", "id", supplier).get("due"));

        assertEquals("Undo its payment first.", refused(() -> menu.undoBill(auth, place, second)));
        menu.undoPayment(auth, place, paid);
        assertEquals("This payment is already undone.", refused(() -> menu.undoPayment(auth, place, paid)));
        money("80", row("items", "productId", id).get("cost"));
        menu.undoBill(auth, place, second);
        money("84", row("items", "productId", id).get("cost")); // What it cost before the undone bill.
        assertEquals(24L, row("items", "productId", id).get("stock"));
        assertEquals("The stock bill was undone", db.queryForObject("SELECT e.void_reason FROM food_court_operating_expense e JOIN mrp_purchase_receipt r ON r.expense_id = e.id WHERE r.id = ?", String.class, second));
        money("2000", row("suppliers", "id", supplier).get("due"));

        // Two are sold: ₹260, less GST 12.38, the cost 168, the operator's share and the payment charge.
        long order = db.queryForObject("INSERT INTO orders (location_id, status, payment_status, payment_method, created_at) VALUES (?, 'COMPLETED', 'PAID', 'RAZORPAY', now()) RETURNING id", Long.class, place);
        db.update("INSERT INTO order_item (order_id, item_id, quantity, total_customer_price, taxable_amount, total_tax) VALUES (?, (SELECT id FROM menu_item WHERE product_id = ? AND location_id = ?), 2, 260, 247.62, 12.38)", order, id, place);
        @SuppressWarnings("unchecked") var month = (Map<String, Object>) menu.read(auth, place).get("month");
        money("260", month.get("sales")); money("12.38", month.get("gst")); money("168", month.get("cost")); money("15.92", month.get("operator")); money("6.11", month.get("gateway")); money("57.59", month.get("ours"));
    }

    private byte[] sheet(Consumer<XSSFSheet> fill) throws Exception {
        try (var book = new XSSFWorkbook(new ByteArrayInputStream(menu.template(auth, place))); var out = new ByteArrayOutputStream()) { fill.accept(book.getSheetAt(0)); book.write(out); return out.toByteArray(); }
    }
    private static void type(XSSFSheet sheet, int row, Object... values) {
        for (int c = 0; c < values.length; c++) if (values[c] instanceof Number n) sheet.getRow(row).getCell(c).setCellValue(n.doubleValue()); else if (values[c] != null) sheet.getRow(row).getCell(c).setCellValue((String) values[c]);
    }
    @Test void aWholeMenuComesFromOneSheet() throws Exception {
        assertTrue(menu.check(auth, place, sheet(sheet -> {})).isEmpty(), "The example and the formulas are not items");
        byte[] file = sheet(sheet -> {
            type(sheet, 3, "Garlic Podi", "Amma", "100 g", "Podis", "YES", "New Foods", "9876500000", 40, 50, 20, 5, "2103", null, 12);
            type(sheet, 4, "Curry Leaf Podi", "Amma", "100 g", "Podis", "no", "new foods", null, 40, 50, 20);
            type(sheet, 5, "Bad", null, null, "Podis", null, "Nobody", null, "ask", 0.5);
        });
        var rows = menu.check(auth, place, file);
        assertEquals(3, rows.size());
        assertTrue(rows.get(0).errors().isEmpty() && rows.get(1).errors().isEmpty(), () -> rows.toString());
        assertTrue(rows.get(0).newSupplier());
        money("65", rows.get(0).item().price());
        assertEquals(false, rows.get(1).item().isVeg());
        assertEquals(List.of("Add the phone of Nobody. They are new here.", "Cost isn't a number."), rows.get(2).errors());
        assertTrue(refused(() -> menu.saveRows(auth, place, rows.stream().map(ExclusiveMenuService.CheckedRow::typed).toList())).startsWith("Something changed"));
        var good = rows.subList(0, 2).stream().map(ExclusiveMenuService.CheckedRow::typed).toList();
        assertEquals(Map.of("added", 2, "updated", 0), menu.saveRows(auth, place, good));
        assertEquals(12L, row("items", "name", "Garlic Podi").get("stock"));
        assertEquals("New Foods", row("items", "name", "Curry Leaf Podi").get("supplierName"));
        assertEquals(Map.of("added", 0, "updated", 2), menu.saveRows(auth, place, good));
        assertEquals("This isn't the exclusive menu sheet. Get the sheet, fill it in, and choose that one.", refused(() -> menu.check(auth, place, sheet(sheet -> sheet.getRow(1).getCell(7).setCellValue("Price")))));
    }
}
