package com.broandbro.qrapp.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.dto.bulkupload.BulkMenuCommitRequest;
import com.broandbro.qrapp.dto.bulkupload.BulkMenuRowDto;
import com.broandbro.qrapp.dto.pricing.PriceSetRequest;
import com.broandbro.qrapp.entity.Category;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.repository.CategoryRepository;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.OperatorAccess;
import com.broandbro.qrapp.service.PricingService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.service.bulkupload.BulkMenuRowValidator;
import com.broandbro.qrapp.service.bulkupload.BulkMenuUploadService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

/** An operator's menu, from being sent to being on the menu, against the real tables. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class MenuPriceReviewDatabaseTest {
    JdbcTemplate root, db;
    String schema;
    BulkMenuUploadService uploads;
    MenuPriceReviewController reviews;
    final MenuRepository menu = mock(MenuRepository.class);
    final CategoryRepository categories = mock(CategoryRepository.class);
    final LocationRepository locations = mock(LocationRepository.class);
    final PricingService prices = mock(PricingService.class);
    final UserService users = mock(UserService.class);
    final Authentication who = new TestingAuthenticationToken("+919000000001", "x");
    List<MenuItem> added = List.of();

    @BeforeEach @SuppressWarnings("unchecked") void setup() throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        schema = "menu_review_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE SCHEMA " + schema);
        db = new JdbcTemplate(new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, "postgres", "queue_test"));
        db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY, name TEXT, is_active BOOLEAN)");
        db.execute("CREATE TABLE users(id BIGINT PRIMARY KEY)");
        db.execute("CREATE TABLE orders(id BIGINT PRIMARY KEY, order_number TEXT, location_id BIGINT, created_at TIMESTAMP, status TEXT, payment_status TEXT, payment_method TEXT, pre_order BOOLEAN, grand_total NUMERIC(10,2), tax NUMERIC(10,2), refund_amount NUMERIC(10,2))");
        db.execute("CREATE TABLE order_refunds(id BIGINT PRIMARY KEY, order_id BIGINT)");
        db.execute("CREATE TABLE tax_profile(id BIGINT PRIMARY KEY, code TEXT, active BOOLEAN, gst_rate NUMERIC(7,4))");
        db.execute("CREATE TABLE menu_item(id BIGINT PRIMARY KEY, location_id BIGINT, name TEXT, tax_profile_id BIGINT, estimated_cost NUMERIC(10,2), product_type TEXT DEFAULT 'PREPARED_FOOD', is_deleted BOOLEAN DEFAULT false)");
        db.execute("CREATE TABLE order_item(id BIGSERIAL PRIMARY KEY, order_id BIGINT, item_id BIGINT, quantity INT)");
        db.execute("CREATE TABLE order_item_addon(order_item_id BIGINT, price_delta NUMERIC(10,2))");
        db.execute("CREATE TABLE user_location_access(user_id BIGINT, location_id BIGINT, active BOOLEAN)");
        db.execute("CREATE TABLE app_settings(key VARCHAR(128) PRIMARY KEY, value VARCHAR(1024) NOT NULL, description VARCHAR(512), updated_at TIMESTAMPTZ DEFAULT now())");
        for (String file : List.of("V178__food_court_operating_models.sql", "V180__operator_invitation_onboarding.sql", "V207__item_pricing.sql", "V217__menu_price_reviews.sql", "V219__menu_item_approvals.sql", "V220__operator_fixed_payout.sql", "V226__operator_item_cost_snapshot.sql", "V229__item_share.sql", "V230__menu_review_delete.sql"))
            try (var in = new ClassPathResource("db/migration/" + file).getInputStream()) {
                db.execute(new String(in.readAllBytes(), StandardCharsets.UTF_8));
            }
        db.execute("UPDATE app_settings SET value = '18' WHERE key = 'pricing_commission_tax_percent'");
        db.execute("INSERT INTO locations VALUES (1,'Vendor court',true),(2,'Own court',true)");
        db.execute("INSERT INTO tax_profile VALUES (1,'GST_5_INTRA',true,5)");
        db.execute("INSERT INTO food_court_operator(id,legal_name,contact_name,created_by) VALUES (1,'Spicy Kitchen','Ravi','test')");
        db.execute("INSERT INTO location_operating_model_revision(location_id,operating_model,operator_id,platform_commission,space_commission,settlement_cycle,created_by) VALUES (1,'OPERATOR_MANAGED',1,7,10,'WEEKLY','test'),(2,'SELF_OPERATED',NULL,0,0,NULL,'test')");
        db.execute("INSERT INTO operator_onboarding(location_id,invited_business,contact_name,email,phone,status,invite_expires_at,operator_id,created_by) VALUES (1,'Spicy Kitchen','Ravi','cook@example.invalid','1','ACTIVE',now(),1,'test')");

        Location place = new Location(); place.setId(1L); place.setActive(true);
        Category rice = new Category(); rice.setId(5L); rice.setName("Rice");
        when(locations.findById(1L)).thenReturn(Optional.of(place));
        when(categories.findByLocationIdAndNameAndIsDeletedFalse(1L, "Rice")).thenReturn(Optional.of(rice));
        when(menu.findByNameIgnoreCaseAndCategoryIdAndLocationId(any(), any(), any())).thenReturn(Optional.empty());
        when(menu.saveAll(any())).thenAnswer(call -> {
            added = new ArrayList<>((List<MenuItem>) call.getArgument(0));
            for (int i = 0; i < added.size(); i++) added.get(i).setId(100L + i);
            return added;
        });
        User user = new User(); user.setRole(UserRole.ADMIN);
        when(users.findByPhone(any())).thenReturn(Optional.of(user));
        uploads = new BulkMenuUploadService(List.of(), new BulkMenuRowValidator(), menu, categories, null, prices, mock(ApplicationEventPublisher.class), locations, null, null, db);
        reviews = new MenuPriceReviewController(db, uploads, prices, users, mock(LocationAccessService.class), new ObjectMapper());
    }
    @AfterEach void cleanup() { if (root != null && schema != null) root.execute("DROP SCHEMA " + schema + " CASCADE"); }

    static BulkMenuRowDto row(String name, String cost, String profit) {
        var row = new BulkMenuRowDto();
        row.setName(name); row.setCategoryName("Rice"); row.setCost(new BigDecimal(cost)); row.setProfitPercent(new BigDecimal(profit)); row.setIsVeg("YES");
        return row;
    }
    long send(BulkMenuRowDto... rows) {
        return (Long) reviews.create(new MenuPriceReviewController.NewReview(1L, "menu.xlsx", new ArrayList<>(List.of(rows)), null), who).get("id");
    }
    @SuppressWarnings("unchecked") List<Map<String, Object>> items(long id) { return (List<Map<String, Object>>) reviews.read(id).get("items"); }
    static long idOf(Map<String, Object> item) { return (Long) item.get("id"); }
    static BigDecimal n(String value) { return new BigDecimal(value); }
    static void is(String expected, Object actual) { assertEquals(0, n(expected).compareTo((BigDecimal) actual), "was " + actual); }
    static MenuPriceReviewController.Approval approval(Map<String, Object> item, String price) {
        return new MenuPriceReviewController.Approval(List.of(new MenuPriceReviewController.Approved(idOf(item), price == null ? null : n(price), null)));
    }
    static MenuPriceReviewController.Approval atShare(Map<String, Object> item, String share) {
        return new MenuPriceReviewController.Approval(List.of(new MenuPriceReviewController.Approved(idOf(item), null, n(share))));
    }
    static MenuPriceReviewController.Question question(String message, String cost, String profit) {
        return new MenuPriceReviewController.Question(message, cost == null ? null : n(cost), profit == null ? null : n(profit));
    }
    List<PriceSetRequest> pricesSet(int times) {
        var set = ArgumentCaptor.forClass(PriceSetRequest.class);
        verify(prices, times(times)).setSellingPrice(set.capture());
        return set.getAllValues();
    }

    @Test void aSuperAdminsUploadSetsThePriceAndTheOperatorsPay() {
        var forged = row("Biryani", "50", "50"); forged.setPrice(n("1"));
        var request = new BulkMenuCommitRequest(); request.setLocationId(1L); request.setRows(new ArrayList<>(List.of(forged)));
        assertEquals(1, uploads.commit(request).getInsertedCount());
        is("50", added.get(0).getEstimatedCost()); is("50", added.get(0).getTargetProfitPercent()); is("75", added.get(0).getOperatorCredit());
        is("100", pricesSet(1).get(0).sellingPrice());
    }

    @Test @SuppressWarnings("unchecked") void nothingIsOnTheMenuUntilItIsApproved() {
        long id = send(row("Biryani", "50", "50"), row("Pulao", "35", "50"), row("Khichdi", "20", "40"));
        verify(menu, never()).saveAll(any());
        verify(prices, never()).setSellingPrice(any());
        assertEquals("OPERATOR_MANAGED", ((Map<String, Object>) reviews.read(id).get("terms")).get("operatingModel"));
        var items = items(id);
        assertEquals(1, reviews.approve(id, approval(items.get(0), null), who).get("approved"));
        assertEquals(List.of("Biryani"), added.stream().map(MenuItem::getName).toList(), "Only the approved one");
        reviews.approve(id, approval(items.get(1), "80"), who);
        var set = pricesSet(2);
        is("100", set.get(0).sellingPrice()); is("80", set.get(1).sellingPrice());
        is("52.50", added.get(0).getOperatorCredit());
        reviews.reject(id, idOf(items.get(2)), question("We already have one", null, null), who);
        assertThrows(ResponseStatusException.class, () -> reviews.approve(id, approval(items.get(2), null), who), "Decided once");
        var row = reviews.list().get(0);
        assertEquals(List.of(0L, 2L, 1L), List.of(row.get("waiting"), row.get("approved"), row.get("rejected")));
        assertEquals("We already have one", ((List<Map<String, Object>>) items(id).get(2).get("messages")).get(0).get("body"));
    }

    @Test void ourShareIsChosenForEachItemAndTheOperatorsPayStays() {
        long id = send(row("Idli", "20", "100"), row("Vada", "20", "100"));
        assertThrows(ResponseStatusException.class, () -> reviews.approve(id, atShare(items(id).get(0), "61"), who));
        reviews.approve(id, atShare(items(id).get(0), "25"), who);
        is("25", added.get(0).getBroSharePercent()); is("40", added.get(0).getOperatorCredit()); is("25", items(id).get(0).get("sharePercent"));
        reviews.approve(id, atShare(items(id).get(1), "17"), who);
        assertNull(added.get(0).getBroSharePercent(), "The usual share is not a choice of its own");
        var set = pricesSet(2); is("60", set.get(0).sellingPrice()); is("55", set.get(1).sellingPrice());
        assertFalse(reviews.mine(1L, who).get(0).containsKey("sharePercent"), "Operators don't see it");
        // The numbers change later: the dish keeps its share unless we choose another.
        MenuItem live = new MenuItem(); live.setId(9L); live.setBroSharePercent(n("25"));
        when(menu.findByNameIgnoreCaseAndCategoryIdAndLocationId("Idli", 5L, 1L)).thenReturn(Optional.of(live));
        long next = send(row("Idli", "30", "100")); is("25", items(next).get(0).get("sharePercent"));
        reviews.approve(next, approval(items(next).get(0), null), who);
        is("25", live.getBroSharePercent()); is("60", live.getOperatorCredit());
    }

    @Test @SuppressWarnings("unchecked") void aQuestionIsAnsweredInTheAppAndThenDecided() {
        long id = send(row("Biryani", "50", "80")), item = idOf(items(id).get(0));
        assertThrows(ResponseStatusException.class, () -> reviews.reply(item, new MenuPriceReviewController.Reply(1L, "Hello", n("50"), n("80")), who), "Nothing was asked yet");
        assertThrows(ResponseStatusException.class, () -> reviews.ask(id, item, question(" ", null, "40"), who), "A reason is needed");
        reviews.ask(id, item, question("Why 80%?", "50", "40"), who);
        assertEquals(1, reviews.waiting(1L, who).get("count"));
        var mine = reviews.mine(1L, who).get(0);
        for (String secret : List.of("priceNow", "sellingPrice", "gstRate")) assertFalse(mine.containsKey(secret), secret);
        assertEquals(false, mine.get("onMenu"));
        assertEquals("ASKED", mine.get("status")); assertNull(mine.get("suggestedCost"), "The same cost is not a suggestion"); is("40", mine.get("suggestedProfitPercent"));
        assertThrows(ResponseStatusException.class, () -> reviews.reply(item, new MenuPriceReviewController.Reply(2L, "x", n("50"), n("80")), who), "Another food court's item");
        assertThrows(ResponseStatusException.class, () -> reviews.reply(item, new MenuPriceReviewController.Reply(1L, "", n("50"), n("60")), who), "Other numbers need a reason");
        reviews.reply(item, new MenuPriceReviewController.Reply(1L, "Basmati costs more", n("50"), n("60")), who);
        assertEquals("WAITING", items(id).get(0).get("status")); is("60", items(id).get(0).get("profitPercent")); assertNull(items(id).get(0).get("suggestedProfitPercent"));
        reviews.ask(id, item, question("Can you do 40%?", null, "40"), who);
        reviews.reply(item, new MenuPriceReviewController.Reply(1L, null, n("50"), n("40")), who); // Accepting needs no words.
        assertEquals(4, ((List<Map<String, Object>>) items(id).get(0).get("messages")).size());
        verify(menu, never()).saveAll(any());
        reviews.approve(id, approval(items(id).get(0), null), who);
        is("70", added.get(0).getOperatorCredit());
        assertEquals(0, reviews.waiting(1L, who).get("count"));
    }

    @Test void sendingAnItemAgainReplacesItAndApprovedOnesAreLeftOut() {
        long first = send(row("Biryani", "50", "50"));
        long second = send(row("biryani", "55", "50"));
        assertEquals(0, items(first).size()); assertEquals(1, items(second).size()); assertEquals(1, reviews.list().size());
        MenuItem live = new MenuItem(); live.setId(9L); live.setEstimatedCost(n("20")); live.setTargetProfitPercent(n("40"));
        when(menu.findByNameIgnoreCaseAndCategoryIdAndLocationId("Khichdi", 5L, 1L)).thenReturn(Optional.of(live));
        send(row("Khichdi", "20", "40")); // On the menu from before approvals, so it still needs one.
        live.agreeOperatorCredit(true);
        long change = send(row("Khichdi", "25", "40"));
        var back = reviews.create(new MenuPriceReviewController.NewReview(1L, "m", new ArrayList<>(List.of(row("Khichdi", "20", "40"))), null), who);
        assertEquals(0, back.get("items")); assertEquals(0, items(change).size(), "Going back to the approved numbers takes the request back");
        assertThrows(ResponseStatusException.class, () -> send(row("Khichdi", "20", "40")), "Nothing left to take back");
        assertEquals(1, reviews.create(new MenuPriceReviewController.NewReview(1L, "m", new ArrayList<>(List.of(row("Khichdi", "20", "40"), row("Pulao", "35", "50"))), "Festival menu"), who).get("alreadyApproved"));
    }

    @Test @SuppressWarnings("unchecked") void aRequestIsDeletedForBothSidesAndCanBePutBack() {
        long id = send(row("Biryani", "50", "50"), row("Pulao", "35", "50"));
        long biryani = idOf(items(id).get(0)), pulao = idOf(items(id).get(1));
        var gone = reviews.delete(chosen(biryani), who);
        assertEquals(List.of(biryani), gone.get("ids")); assertEquals(0, gone.get("offMenu"));
        assertEquals(1, items(id).size()); assertEquals(1, reviews.mine(1L, who).size()); assertEquals(1L, reviews.list().get(0).get("items"));
        assertThrows(ResponseStatusException.class, () -> reviews.delete(chosen(biryani), who), "Only once");
        assertThrows(ResponseStatusException.class, () -> reviews.approve(id, new MenuPriceReviewController.Approval(List.of(new MenuPriceReviewController.Approved(biryani, null, null))), who), "Deleted before it was decided");
        assertThrows(ResponseStatusException.class, () -> reviews.restore(chosen(biryani), new TestingAuthenticationToken("someone-else", "x")));
        reviews.restore(chosen(biryani), who);
        assertEquals("WAITING", items(id).get(0).get("status")); assertEquals(2, reviews.mine(1L, who).size());
        reviews.delete(chosen(biryani, pulao), who);
        assertEquals(0, reviews.list().size(), "Nothing left, so the sheet is gone too");
        send(row("Biryani", "55", "50"));
        assertThrows(ResponseStatusException.class, () -> reviews.restore(chosen(biryani), who), "It was sent again since");
        assertThrows(ResponseStatusException.class, () -> reviews.delete(new MenuPriceReviewController.Chosen(2L, List.of(pulao)), who), "Another food court's item");
        assertThrows(ResponseStatusException.class, () -> reviews.delete(chosen(), who));
        verify(menu, never()).save(any());
    }

    @Test void deletingAnApprovedItemTakesItOffTheMenuWithItsNewerRequest() {
        long id = send(row("Biryani", "50", "50"));
        reviews.approve(id, approval(items(id).get(0), null), who);
        long approved = idOf(items(id).get(0));
        MenuItem live = added.get(0); live.setIsDeleted(false);
        when(menu.findByNameIgnoreCaseAndCategoryIdAndLocationId("Biryani", 5L, 1L)).thenReturn(Optional.of(live));
        when(menu.findByIdAndLocationId(live.getId(), 1L)).thenReturn(Optional.of(live));
        long change = send(row("Biryani", "60", "50"));
        long asked = idOf(items(change).get(0));
        reviews.delete(chosen(asked), who);
        assertFalse(live.getIsDeleted(), "Only the request goes; it stays on sale with its approved numbers");
        reviews.restore(chosen(asked), who);
        var gone = reviews.delete(chosen(approved, asked), who);
        assertEquals(1, gone.get("offMenu")); assertEquals(2, ((List<?>) gone.get("ids")).size());
        assertTrue(live.getIsDeleted()); assertEquals(0, reviews.mine(1L, who).size());
        reviews.restore(chosen(approved, asked), who);
        assertFalse(live.getIsDeleted()); assertEquals(2, reviews.mine(1L, who).size());
    }
    static MenuPriceReviewController.Chosen chosen(Long... ids) { return new MenuPriceReviewController.Chosen(1L, List.of(ids)); }

    @Test void aMenuWithMistakesIsNotAccepted() {
        assertThrows(ResponseStatusException.class, () -> send(row("Biryani", "0", "50")));
        assertThrows(ResponseStatusException.class, () -> send(row("Biryani", "50", "50"), row("biryani", "40", "50")));
        assertEquals(0, reviews.list().size());
    }

    @Test @SuppressWarnings("unchecked") void anOperatorSeesTheirPayAndNoneOfOurCharges() {
        db.execute("INSERT INTO menu_item(id, location_id, name, target_profit_percent, operator_credit) VALUES (1, 1, 'Biryani', 50, 75)");
        var seen = ItemPricingController.withoutPrices(db, 1L, true);
        assertEquals(java.util.Set.of("operatorView", "items"), seen.keySet());
        assertEquals(java.util.Set.of("id", "targetProfitPercent", "operatorCredit"), ((List<Map<String, Object>>) seen.get("items")).get(0).keySet());
        var operators = new OperatorAccess(db);
        User admin = new User(); admin.setId(7L); admin.setRole(UserRole.ADMIN);
        User owner = new User(); owner.setId(8L); owner.setRole(UserRole.SUPER_ADMIN);
        assertTrue(operators.limited(admin, 1L)); assertFalse(operators.limited(admin, 2L)); assertFalse(operators.limited(owner, 1L)); assertFalse(operators.limited(admin, 99L));
        assertTrue(operators.asksFirst(admin), "At our own food courts too"); assertFalse(operators.asksFirst(owner));
        assertEquals(false, ItemPricingController.withoutPrices(db, 2L, false).get("operatorView"));
        db.execute("INSERT INTO user_location_access VALUES (7, 2, true), (7, 1, false)");
        assertFalse(operators.limitedAnywhere(admin));
        db.execute("UPDATE user_location_access SET active = true");
        assertTrue(operators.limitedAnywhere(admin));
    }
}
