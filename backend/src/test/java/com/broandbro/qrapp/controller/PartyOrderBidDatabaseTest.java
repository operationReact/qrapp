package com.broandbro.qrapp.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.controller.PartyOrderBidController.*;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.OperatorEmailService;
import com.broandbro.qrapp.service.PartyAlerts;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.service.WebPushService;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

/** A party offered to operators, from the first price to the payment, against the real tables. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class PartyOrderBidDatabaseTest {
    JdbcTemplate root, db;
    String schema;
    PartyOrderBidController bids;
    final OperatorEmailService email = mock(OperatorEmailService.class);
    final WebPushService push = mock(WebPushService.class);
    final LocationAccessService access = mock(LocationAccessService.class);
    final Authentication who = new TestingAuthenticationToken("+919000000001", "x");

    @BeforeEach void setup() throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        schema = "party_bid_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE SCHEMA " + schema);
        db = new JdbcTemplate(new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, "postgres", "queue_test"));
        db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY, name TEXT, is_active BOOLEAN)");
        db.execute("CREATE TABLE food_court_operator(id BIGINT PRIMARY KEY, legal_name TEXT)");
        db.execute("CREATE TABLE location_operating_model_revision(id BIGSERIAL PRIMARY KEY, location_id BIGINT, operating_model TEXT, operator_id BIGINT)");
        db.execute("CREATE TABLE party_orders(id BIGINT PRIMARY KEY, status TEXT, event_type TEXT, event_date_time TIMESTAMP, number_of_people INT, venue TEXT, special_notes TEXT, user_name TEXT, user_phone TEXT, estimated_total_amount NUMERIC, budget_amount NUMERIC)");
        db.execute("CREATE TABLE party_order_menu_items(id BIGSERIAL PRIMARY KEY, party_order_id BIGINT, item_name TEXT)");
        db.execute("CREATE TABLE users(id BIGINT PRIMARY KEY, role TEXT, active BOOLEAN)");
        db.execute("CREATE TABLE user_location_access(user_id BIGINT, location_id BIGINT, active BOOLEAN)");
        db.execute("CREATE TABLE operator_onboarding(id BIGSERIAL PRIMARY KEY, location_id BIGINT, operator_id BIGINT, status TEXT, email TEXT, contact_name TEXT)");
        for (String file : List.of("V221__party_operator_bids.sql", "V223__operator_alerts.sql"))
            try (var in = new ClassPathResource("db/migration/" + file).getInputStream()) { db.execute(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        db.execute("INSERT INTO users VALUES (21,'ADMIN',true),(22,'ADMIN',false),(23,'KITCHEN_STAFF',true)");
        db.execute("INSERT INTO user_location_access VALUES (21,1,true),(22,1,true),(23,1,true)");
        db.execute("INSERT INTO operator_onboarding(location_id,operator_id,status,email,contact_name) VALUES (1,11,'ACTIVE','cook@example.invalid','Ravi'),(1,99,'ACTIVE','former@example.invalid','Old')");
        db.execute("INSERT INTO locations VALUES (1,'First',true),(2,'Second',true),(3,'Ours',true)");
        db.execute("INSERT INTO food_court_operator VALUES (11,'Op one'),(12,'Op two')");
        db.execute("INSERT INTO location_operating_model_revision(location_id,operating_model,operator_id) VALUES (1,'OPERATOR_MANAGED',11),(2,'OPERATOR_MANAGED',12),(3,'SELF_OPERATED',NULL)");
        db.execute("INSERT INTO party_orders VALUES (5,'NEW','Birthday',now()+interval '9 days',50,'Block B','No onion','Asha','9000000000',12500,15000)");
        db.execute("INSERT INTO party_order_menu_items(party_order_id,item_name) VALUES (5,'Veg Biryani'),(5,'Raita')");
        var users = mock(UserService.class);
        when(users.findByPhone(any())).thenReturn(Optional.of(new User()));
        bids = new PartyOrderBidController(db, users, access, new PartyAlerts(db, email, push));
    }
    @AfterEach void drop() { if (schema != null) root.execute("DROP SCHEMA " + schema + " CASCADE"); }

    static BigDecimal rupees(String value) { return new BigDecimal(value); }
    static void refused(HttpStatus status, org.junit.jupiter.api.function.Executable call) { assertEquals(status, assertThrows(ResponseStatusException.class, call).getStatusCode()); }
    Map<String, Object> seenBy(long location) { return bids.mine(location, who).get(0); }
    long bid(long location) { return ((Number) seenBy(location).get("id")).longValue(); }
    String status(long location) { return (String) seenBy(location).get("status"); }
    void ask(Long... locations) { bids.ask(new Ask(5L, List.of(locations), "Plates too", null), who); }
    void price(long location, String amount) { bids.price(bid(location), new Price(rupees(amount), null), who); }
    void give(long location, String amount) { bids.give(new Give(5L, location, rupees(amount), null), who); }
    void accept(long location, String amount) { bids.accept(bid(location), new Price(rupees(amount), null), who); }

    @Test void theLowestPriceWinsAndTheOperatorIsPaidExactlyThat() {
        assertEquals(List.of("First", "Second"), bids.operators().stream().map(row -> row.get("locationName")).toList());
        ask(1L, 2L);
        assertEquals(1, bids.waiting(1L, who).get("count"));
        assertEquals("Veg Biryani, Raita", seenBy(1).get("dishes"));
        assertNull(seenBy(1).get("customerPhone"), "Contact details come after they accept");
        assertFalse(seenBy(1).keySet().stream().anyMatch(key -> key.matches("(?i).*(budget|estimated).*")), "The customer's price is never shown");
        price(1, "9000"); price(2, "8000"); price(1, "8500");
        assertEquals(0, bids.waiting(1L, who).get("count"));
        assertEquals(List.of("Second", "First"), bids.all().stream().map(row -> row.get("locationName")).toList());
        give(2, "8000");
        assertEquals("PRICED", status(1), "The others stay in reserve until it is accepted");
        assertEquals(1, bids.waiting(2L, who).get("count"));
        refused(HttpStatus.CONFLICT, () -> accept(2, "7000"));
        accept(2, "8000");
        assertEquals("CLOSED", status(1)); assertEquals("9000000000", seenBy(2).get("customerPhone")); assertNull(seenBy(1).get("customerPhone"));
        refused(HttpStatus.CONFLICT, () -> give(1, "8500"));
        refused(HttpStatus.CONFLICT, () -> bids.delivered(bid(2), who)); // not booked by the customer yet
        db.execute("UPDATE party_orders SET status='CONFIRMED'");
        bids.delivered(bid(2), who);
        refused(HttpStatus.BAD_REQUEST, () -> bids.paid(bid(2), new Payment(rupees("8000"), " "), who));
        bids.paid(bid(2), new Payment(rupees("8000"), "UTR1"), who);
        refused(HttpStatus.CONFLICT, () -> bids.paid(bid(2), new Payment(rupees("8000"), "UTR2"), who));
        assertEquals("UTR1", seenBy(2).get("paidReference"));
    }
    @Test void aPartyTakenBackOrTurnedDownCanGoToSomeoneElse() {
        ask(1L, 2L); price(1, "9000"); price(2, "8000");
        give(2, "7500"); // our own price
        bids.decline(bid(2), new Reason("Too low"), who);
        give(1, "9000"); accept(1, "9000");
        refused(HttpStatus.BAD_REQUEST, () -> bids.takeBack(bid(1), new Reason("")));
        bids.takeBack(bid(1), new Reason("The date moved"));
        assertEquals("The date moved", seenBy(1).get("reason")); assertNull(seenBy(1).get("customerPhone"));
        give(2, "8000"); accept(2, "8000");
        assertEquals("ACCEPTED", status(2));
    }
    @Test void aPartyCanBeGivenWithoutAskingForPrices() {
        give(1, "8200");
        refused(HttpStatus.CONFLICT, () -> give(2, "8000"));
        refused(HttpStatus.CONFLICT, () -> ask(2L));
        accept(1, "8200");
        assertEquals(0, rupees("8200").compareTo((BigDecimal) seenBy(1).get("agreedPrice")));
    }
    @Test void whatIsNotAllowed() {
        refused(HttpStatus.BAD_REQUEST, () -> ask(3L)); // our own food court
        refused(HttpStatus.BAD_REQUEST, () -> give(1, "0"));
        refused(HttpStatus.BAD_REQUEST, () -> bids.ask(new Ask(5L, List.of(1L), null, Instant.now().minusSeconds(60)), who));
        ask(1L);
        db.execute("UPDATE party_operator_bid SET reply_by = now() - interval '1 minute'");
        assertEquals(0, bids.waiting(1L, who).get("count"));
        refused(HttpStatus.CONFLICT, () -> price(1, "9000"));
        ask(1L); // asked again, with more time
        doThrow(new AccessDeniedException("no")).when(access).requireLocationAccess(any(), eq(1L));
        long id = db.queryForObject("SELECT id FROM party_operator_bid", Long.class);
        assertThrows(AccessDeniedException.class, () -> bids.price(id, new Price(rupees("9000"), null), who));
        reset(access);
        db.execute("UPDATE party_orders SET status='CANCELLED'");
        refused(HttpStatus.CONFLICT, () -> price(1, "9000"));
        refused(HttpStatus.CONFLICT, () -> ask(2L));
        assertEquals(true, seenBy(1).get("cancelled"));
        db.execute("UPDATE party_orders SET status='NEW'");
        db.execute("INSERT INTO location_operating_model_revision(location_id,operating_model,operator_id) VALUES (1,'OPERATOR_MANAGED',12)");
        assertTrue(bids.mine(1L, who).isEmpty(), "A new operator doesn't see the last one's parties");
    }

    private OperatorEmailService.PartyAlertMail lastMail(int count) {
        var mail = org.mockito.ArgumentCaptor.forClass(OperatorEmailService.PartyAlertMail.class);
        verify(email, times(count)).sendPartyAlert(mail.capture());
        return mail.getValue();
    }
    @Test void theOperatorIsToldByEmailAndOnTheirDevicesWithoutTheCustomersDetails() {
        when(push.send(any(), any())).thenReturn(2);
        ask(1L, 2L);
        var mail = lastMail(1); // The second operator has no email address.
        assertEquals("cook@example.invalid", mail.recipient());
        assertTrue(mail.words().startsWith("Birthday for 50 guests on "), mail.words());
        String all = mail.title() + mail.words() + mail.facts().stream().map(fact -> String.join(" ", fact)).toList();
        for (String secret : List.of("Asha", "9000000000", "12500", "12,500", "15000", "15,000")) assertFalse(all.contains(secret), secret);
        assertTrue(all.contains("Veg Biryani, Raita") && all.contains("Plates too"));
        verify(push).send(eq(List.of(21L)), any());
        var rows = bids.all();
        assertEquals(List.of("SENT", "NO_ADDRESS"), List.of(rows.get(0).get("emailStatus"), rows.get(1).get("emailStatus")));
        assertEquals(2, rows.get(0).get("alertedDevices"));

        doThrow(new IllegalStateException()).when(email).sendPartyAlert(any());
        give(1, "7800"); // An email that fails must not undo it.
        assertEquals("CHOSEN", status(1));
        assertEquals("A party for ₹7,800. Accept it?", lastMail(2).title());
        assertEquals("FAILED", bids.all().stream().filter(row -> row.get("locationId").equals(1L)).findFirst().orElseThrow().get("emailStatus"));
        new PartyAlerts(db, email, push).cancelled(5L);
        assertEquals("The party is cancelled", lastMail(3).title());
    }
}
