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
import com.broandbro.qrapp.service.OperatorEmailService;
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
    final OperatorEmailService email = mock(OperatorEmailService.class);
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
        db.execute("CREATE TABLE menu_item(id BIGINT PRIMARY KEY, location_id BIGINT, name TEXT, tax_profile_id BIGINT, is_deleted BOOLEAN DEFAULT false)");
        db.execute("CREATE TABLE app_settings(key VARCHAR(128) PRIMARY KEY, value VARCHAR(1024) NOT NULL, description VARCHAR(512), updated_at TIMESTAMPTZ DEFAULT now())");
        for (String file : List.of("V178__food_court_operating_models.sql", "V180__operator_invitation_onboarding.sql", "V207__item_pricing.sql", "V217__menu_price_reviews.sql"))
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
        when(email.enabled()).thenReturn(true);
        uploads = new BulkMenuUploadService(List.of(), new BulkMenuRowValidator(), menu, categories, null, prices, mock(ApplicationEventPublisher.class), locations, null, null, db);
        reviews = new MenuPriceReviewController(db, uploads, prices, email, users, mock(LocationAccessService.class), new ObjectMapper());
    }
    @AfterEach void cleanup() { if (root != null && schema != null) root.execute("DROP SCHEMA " + schema + " CASCADE"); }

    static BulkMenuRowDto row(String name, String cost, String profit) {
        var row = new BulkMenuRowDto();
        row.setName(name); row.setCategoryName("Rice"); row.setCost(new BigDecimal(cost)); row.setProfitPercent(new BigDecimal(profit)); row.setIsVeg("YES");
        return row;
    }
    long send(BulkMenuRowDto... rows) {
        return (Long) reviews.create(new MenuPriceReviewController.NewReview(1L, "menu.xlsx", new ArrayList<>(List.of(rows))), who).get("id");
    }
    @SuppressWarnings("unchecked") List<Map<String, Object>> items(long id) { return (List<Map<String, Object>>) reviews.read(id).get("items"); }
    static BigDecimal n(String value) { return new BigDecimal(value); }
    static void is(String expected, Object actual) { assertEquals(0, n(expected).compareTo((BigDecimal) actual), "was " + actual); }
    List<PriceSetRequest> pricesSet(int times) {
        var set = ArgumentCaptor.forClass(PriceSetRequest.class);
        verify(prices, times(times)).setSellingPrice(set.capture());
        return set.getAllValues();
    }

    @Test void uploadSavesCostAndProfitAndWorksOutThePrice() {
        var forged = row("Biryani", "50", "50"); forged.setPrice(n("1"));
        var request = new BulkMenuCommitRequest(); request.setLocationId(1L); request.setRows(new ArrayList<>(List.of(forged)));
        assertEquals(1, uploads.commit(request).getInsertedCount());
        is("50", added.get(0).getEstimatedCost()); is("50", added.get(0).getTargetProfitPercent());
        is("100", pricesSet(1).get(0).sellingPrice());
    }

    @Test @SuppressWarnings("unchecked") void suggestionsAreEmailedThenPutLive() {
        long id = send(row("Biryani", "50", "50"), row("Pulao", "35", "50"), row("Khichdi", "20", "40"));
        assertEquals("WAITING", reviews.sent(1L, who).get(0).get("status"));
        var read = reviews.read(id);
        assertEquals("cook@example.invalid", read.get("email"));
        assertEquals("OPERATOR_MANAGED", ((Map<String, Object>) read.get("terms")).get("operatingModel"));
        var items = items(id);
        assertNull(items.get(0).get("priceNow")); is("5", items.get(0).get("gstRate"));
        assertThrows(ResponseStatusException.class, () -> reviews.send(id, new MenuPriceReviewController.SendRequest("cook@example.invalid")), "Nothing to email yet");
        reviews.suggest(id, (Long) items.get(0).get("id"), new MenuPriceReviewController.Suggestion(n("50"), n("40"), null, " Too high "));
        reviews.suggest(id, (Long) items.get(1).get("id"), new MenuPriceReviewController.Suggestion(n("35"), n("50"), n("75"), null));
        items = items(id);
        assertNull(items.get(0).get("suggestedCost"), "The same cost is not a change");
        is("40", items.get(0).get("suggestedProfitPercent"));
        assertEquals(1L, reviews.list().get(0).get("changes"), "A selling price is ours alone, so it is not a change for the operator");

        assertThrows(ResponseStatusException.class, () -> reviews.send(id, new MenuPriceReviewController.SendRequest("a@b.in, c@d.in")));
        assertEquals(200, reviews.send(id, new MenuPriceReviewController.SendRequest("cook@example.invalid")).getStatusCode().value());
        assertEquals(429, reviews.send(id, new MenuPriceReviewController.SendRequest("cook@example.invalid")).getStatusCode().value());
        var mail = ArgumentCaptor.forClass(OperatorEmailService.MenuReviewMail.class);
        verify(email, times(1)).sendMenuReview(mail.capture());
        assertEquals(1, mail.getValue().changes().size()); assertEquals(3, mail.getValue().items()); assertEquals("Ravi", mail.getValue().contact());
        is("50", mail.getValue().changes().get(0).newCost()); assertEquals("Too high", mail.getValue().changes().get(0).note());
        assertEquals("SENT", reviews.sent(1L, who).get(0).get("status"));

        assertEquals(3, reviews.putLive(id, who).getInsertedCount());
        is("40", added.get(0).getTargetProfitPercent());
        var set = pricesSet(3);
        is("95", set.get(0).sellingPrice()); is("75", set.get(1).sellingPrice()); is("39", set.get(2).sellingPrice());
        assertEquals("LIVE", reviews.sent(1L, who).get(0).get("status"));
        assertThrows(ResponseStatusException.class, () -> reviews.putLive(id, who), "Only once");
        assertThrows(ResponseStatusException.class, () -> reviews.close(id, who));
    }

    @Test void aFailedEmailLeavesTheReviewWaiting() {
        long id = send(row("Biryani", "50", "50"));
        reviews.suggest(id, (Long) items(id).get(0).get("id"), new MenuPriceReviewController.Suggestion(n("45"), n("50"), null, null));
        when(email.sendMenuReview(any())).thenThrow(new OperatorEmailService.ProviderRejected());
        assertEquals(503, reviews.send(id, new MenuPriceReviewController.SendRequest("cook@example.invalid")).getStatusCode().value());
        assertEquals("WAITING", reviews.list().get(0).get("status"));
        reviews.close(id, who);
        assertEquals("CLOSED", reviews.list().get(0).get("status"));
    }

    @Test void aMenuWithMistakesIsNotAccepted() {
        assertThrows(ResponseStatusException.class, () -> send(row("Biryani", "0", "50")));
        assertThrows(ResponseStatusException.class, () -> send(row("Biryani", "50", "50"), row("biryani", "40", "50")));
        assertEquals(0, reviews.list().size());
    }
}
