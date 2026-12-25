package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.repository.UserRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.web.server.ResponseStatusException;

/** Runs the real migration and SQL against PostgreSQL. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class WallDatabaseTest {
    static final String HOST = "+911", GUEST = "+912", OTHER = "+913";
    JdbcTemplate root, db;
    String schema;
    final UserRepository users = mock(UserRepository.class);
    final WalletService wallet = mock(WalletService.class);
    WallService wall;

    @BeforeEach void setup() {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        schema = "wall_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE SCHEMA " + schema);
        var ds = new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, "postgres", "queue_test");
        db = new JdbcTemplate(ds);
        db.execute("CREATE TABLE users(id BIGINT PRIMARY KEY, phone TEXT, name TEXT)");
        db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY, name TEXT)");
        db.execute("CREATE TABLE app_settings(key VARCHAR(128) PRIMARY KEY, value VARCHAR(1024) NOT NULL, description VARCHAR(512), updated_at TIMESTAMPTZ DEFAULT now())");
        db.execute("CREATE TABLE party_orders(id BIGINT PRIMARY KEY, user_id BIGINT, event_type TEXT, number_of_people INT, status TEXT, estimated_amount NUMERIC(12,2), estimated_total_amount NUMERIC(12,2), estimated_total_profit NUMERIC(12,2), created_at TIMESTAMPTZ DEFAULT now())");
        db.execute("CREATE TABLE party_order_menu_items(id BIGSERIAL PRIMARY KEY, party_order_id BIGINT, item_name TEXT)");
        db.execute("CREATE TABLE hall_of_happiness_submissions(id BIGINT PRIMARY KEY, customer_id BIGINT)");
        db.execute("CREATE TABLE hall_of_happiness_photos(id BIGINT PRIMARY KEY, submission_id BIGINT, party_order_id BIGINT, customer_id BIGINT, location_id BIGINT, is_global BOOLEAN DEFAULT false, source_type TEXT DEFAULT 'CUSTOMER', status TEXT DEFAULT 'PUBLISHED', consent_status TEXT DEFAULT 'GRANTED', event_label TEXT, caption TEXT, description TEXT, image_url TEXT DEFAULT 'full', thumbnail_url TEXT DEFAULT 'thumb', display_order INT DEFAULT 0, published_at TIMESTAMPTZ DEFAULT now())");
        db.execute("CREATE TABLE hall_of_happiness_blocks(user_id BIGINT, blocked_user_id BIGINT, PRIMARY KEY (user_id, blocked_user_id))");
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V208__wall_of_happiness.sql")).execute(ds);
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V209__party_payments_and_wall_posts.sql")).execute(ds);
        db.execute("INSERT INTO users VALUES (1,'+911','Host'),(2,'+912','Guest'),(3,'+913','Other')");
        db.execute("INSERT INTO locations VALUES (1,'Meenakshi Towers'),(2,'Pragati Nagar')");
        db.execute("INSERT INTO party_orders(id,user_id,event_type,number_of_people,status,estimated_total_amount) VALUES (50,1,'Birthday',40,'COMPLETED',9960)");
        db.execute("INSERT INTO party_order_menu_items(party_order_id,item_name) VALUES (50,'Biryani'),(50,'Cake')");
        db.execute("INSERT INTO hall_of_happiness_submissions(id,customer_id,title,show_menu) VALUES (7,1,'Rohan turns 30',true)");
        db.execute("INSERT INTO hall_of_happiness_photos(id,submission_id,party_order_id,customer_id,location_id,caption,status) VALUES (10,7,50,1,1,'Fun','PUBLISHED'),(11,7,50,1,1,'Fun','PUBLISHED'),(12,7,50,1,1,'Fun','REJECTED')");
        db.execute("INSERT INTO hall_of_happiness_photos(id,is_global,source_type,event_label,display_order) VALUES (20,true,'ADMIN_CURATED','Team lunch',5)");
        for (var u : Map.of(HOST, 1L, GUEST, 2L, OTHER, 3L).entrySet()) {
            User user = User.builder().id(u.getValue()).phone(u.getKey()).build();
            when(users.findByPhone(u.getKey())).thenReturn(Optional.of(user));
            when(users.findById(u.getValue())).thenReturn(Optional.of(user));
        }
        wall = new WallService(db, users, wallet);
    }
    @AfterEach void cleanup() { root.execute("DROP SCHEMA " + schema + " CASCADE"); }

    @SuppressWarnings("unchecked") List<Map<String, Object>> posts(Long location, String phone) { return (List<Map<String, Object>>) wall.feed(location, null, 0, phone).get("posts"); }
    void party(long id, String status) {
        db.update("INSERT INTO party_orders(id,user_id,number_of_people,status,estimated_total_amount) VALUES (?,2,40,?,11160)", id, status);
    }

    @Test void onePartyIsOnePostWithItsPublishedPhotos() {
        var feed = posts(1L, null);
        assertEquals(List.of(10L, 20L), feed.stream().map(p -> p.get("id")).toList());
        var post = feed.get(0);
        assertEquals("Rohan turns 30", post.get("title"));
        assertEquals(2, ((List<?>) post.get("photos")).size());
        assertEquals(List.of("Biryani", "Cake"), post.get("menu"));
        assertEquals(0, new BigDecimal("249").compareTo((BigDecimal) post.get("perGuest")));
        assertEquals(List.of(20L), posts(2L, null).stream().map(p -> p.get("id")).toList());
        assertEquals(List.of("Birthday", "Team lunch"), wall.feed(1L, null, 0, null).get("types"));
        assertEquals(1, ((List<?>) wall.feed(1L, "Birthday", 0, null).get("posts")).size());
        assertFalse((Boolean) wall.feed(1L, null, 0, null).get("more"));
    }

    @Test void menuAndPriceStayPrivateUnlessTheHostSharesThem() {
        db.execute("UPDATE hall_of_happiness_submissions SET show_menu = false");
        var post = wall.post(10L, null);
        assertEquals(List.of(), post.get("menu"));
        assertNull(post.get("perGuest"));
        assertNull(post.get("guests"));
    }

    @Test void hiddenPostsCannotBeOpenedOrLoved() {
        db.execute("INSERT INTO hall_of_happiness_blocks VALUES (2, 1)");
        assertEquals(List.of(20L), posts(1L, GUEST).stream().map(p -> p.get("id")).toList());
        assertThrows(ResponseStatusException.class, () -> wall.love(10L, GUEST, true));
        db.execute("UPDATE hall_of_happiness_photos SET consent_status = 'REVOKED' WHERE submission_id = 7");
        assertThrows(ResponseStatusException.class, () -> wall.post(10L, null));
    }

    @Test void oneLoveEachAndItCanBeTakenBack() {
        wall.love(10L, GUEST, true); wall.love(10L, GUEST, true);
        assertEquals(2L, wall.love(10L, OTHER, true).get("likes"));
        assertEquals(true, posts(1L, GUEST).get(0).get("liked"));
        assertEquals(false, posts(1L, HOST).get(0).get("liked"));
        assertEquals(1L, wall.love(10L, GUEST, false).get("likes"));
    }

    @Test void theTotalComesFromSavedPricesThatAreSwitchedOn() {
        assertTrue(wall.menus(false).isEmpty());
        Long meal = db.queryForObject("SELECT id FROM party_menu WHERE name = 'Party meal'", Long.class);
        Long cake = db.queryForObject("SELECT id FROM party_menu WHERE name = 'Birthday cake'", Long.class);
        assertThrows(ResponseStatusException.class, () -> wall.plan(meal, List.of(), 40));
        db.execute("UPDATE party_menu SET active = true WHERE name IN ('Party meal', 'Birthday cake')");
        var plan = wall.plan(meal, List.of(cake, cake), 40);
        assertEquals(new BigDecimal("11160.00"), plan.total());
        assertEquals(List.of("Biryani", "Starter", "Sweet", "Birthday cake"), plan.dishes());
        assertNull(wall.plan(null, null, 40));
        assertThrows(ResponseStatusException.class, () -> wall.saveMenu(new WallService.Menu(null, "MENU", "Empty", "", BigDecimal.TEN, true, 1), "a"));
        assertThrows(ResponseStatusException.class, () -> wall.saveMenu(new WallService.Menu(null, "EXTRA", "Free", "", BigDecimal.ZERO, true, 1), "a"));
    }

    @Test void aHostIsPaidOnceForAPartyTheirPostBrought() {
        wall.setReward(new BigDecimal("500"));
        party(60, "NEW");
        wall.attach(60L, new WallService.Plan(List.of("Biryani"), new BigDecimal("11160.00")), 10L);
        assertThrows(ResponseStatusException.class, () -> wall.payReward(60L, "boss"));
        db.execute("UPDATE party_orders SET status = 'COMPLETED' WHERE id = 60");
        wall.setReward(BigDecimal.ZERO); // the promise made at booking still stands
        var results = wall.results(LocalDate.now().minusDays(2), LocalDate.now().plusDays(1));
        assertEquals(1, ((List<?>) results.get("rewardsDue")).size());
        assertEquals(1L, results.get("done"));
        assertEquals(0, new BigDecimal("11160").compareTo((BigDecimal) results.get("sales")));
        wall.payReward(60L, "boss");
        assertThrows(ResponseStatusException.class, () -> wall.payReward(60L, "boss"));
        verify(wallet, times(1)).creditWallReward(any(), eq(60L), eq(new BigDecimal("500.00")));
        assertEquals(0, ((List<?>) wall.results(LocalDate.now(), LocalDate.now()).get("rewardsDue")).size());
    }

    @Test void nobodyIsRewardedForTheirOwnBookingOrATeamPhoto() {
        wall.setReward(new BigDecimal("500"));
        party(60, "COMPLETED"); party(61, "COMPLETED"); party(62, "COMPLETED");
        db.execute("UPDATE party_orders SET user_id = 1 WHERE id = 60");
        wall.attach(60L, null, 10L); wall.attach(61L, null, 20L); wall.attach(62L, null, 999L);
        assertEquals(0L, db.queryForObject("SELECT count(*) FROM party_orders WHERE wall_reward_amount IS NOT NULL", Long.class));
        assertEquals(2L, db.queryForObject("SELECT count(*) FROM party_orders WHERE inspired_by_post_id IS NOT NULL", Long.class));
    }

    @Test void eachPersonCountsOnceAsAViewer() {
        wall.seen(List.of(10L, 20L, 999L), false, GUEST); wall.seen(List.of(10L), true, GUEST); wall.seen(List.of(10L), false, GUEST);
        wall.seen(List.of(10L), true, HOST);
        var results = wall.results(LocalDate.now().minusDays(1), LocalDate.now().plusDays(1));
        assertEquals(1L, results.get("saw")); assertEquals(1L, results.get("tapped"));
    }

    @Test void photosTheTeamAddsTogetherAreOnePost() {
        db.execute("INSERT INTO hall_of_happiness_photos(id,is_global,source_type,event_label,display_order,joins_photo_id) VALUES (21,true,'ADMIN_CURATED','Team lunch',5,20)");
        var post = posts(2L, null).get(0);
        assertEquals(20L, post.get("id"));
        assertEquals(2, ((List<?>) post.get("photos")).size());
        // One kept at the front comes before the rest.
        db.execute("UPDATE hall_of_happiness_photos SET display_order = -1 WHERE id IN (20, 21)");
        assertEquals(List.of(20L, 10L), posts(1L, null).stream().map(p -> p.get("id")).toList());
    }

    @Test void theTeamSeesHowAPostIsDoing() {
        wall.love(10L, GUEST, true);
        wall.seen(List.of(10L), false, GUEST); wall.seen(List.of(10L), false, OTHER);
        party(60, "NEW"); party(61, "CANCELLED");
        wall.attach(60L, null, 10L); wall.attach(61L, null, 10L);
        assertEquals(List.of(Map.of("id", 10L, "loved", 1L, "saw", 2L, "booked", 1L)), wall.stats(List.of(10L)));
        assertTrue(wall.stats(List.of()).isEmpty());
    }
}
