package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.*;

import com.broandbro.qrapp.dto.LiveOrderResponse;
import com.broandbro.qrapp.entity.*;
import com.broandbro.qrapp.enums.*;
import com.broandbro.qrapp.repository.*;
import java.math.BigDecimal;
import java.sql.DriverManager;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** Which orders the customer sees live on the home screen, on a real PostgreSQL. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(LiveOrderService.class)
class LiveOrderDatabaseTest {
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 25, 13, 0);

    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        String user = System.getenv().getOrDefault("MENU_IMAGE_BATCH_TEST_USER", "postgres");
        String password = System.getenv().getOrDefault("MENU_IMAGE_BATCH_TEST_PASSWORD", "queue_test");
        try (var connection = DriverManager.getConnection(url, user, password); var statement = connection.createStatement()) {
            statement.execute("DROP SCHEMA IF EXISTS live_orders CASCADE");
            statement.execute("CREATE SCHEMA live_orders");
        }
        registry.add("spring.datasource.url", () -> url + (url.contains("?") ? "&" : "?") + "currentSchema=live_orders");
        registry.add("spring.datasource.username", () -> user);
        registry.add("spring.datasource.password", () -> password);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create");
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.properties.hibernate.hbm2ddl.skip_default_import_file", () -> "true");
    }

    @Autowired LiveOrderService live;
    @Autowired OrderRepository orders;
    @Autowired OrderItemRepository lines;
    @Autowired MenuRepository menu;
    @Autowired LocationRepository locations;
    @Autowired UserRepository users;
    private User customer;
    private Location court;

    @BeforeEach
    void setUp() {
        customer = users.save(User.builder().phone("+919000000001").password("x").role(UserRole.CUSTOMER)
                .isAdmin(false).isSuperUser(false).termsAccepted(false).build());
        court = new Location();
        court.setName("Meenakshi Towers");
        court.setCode("MEENAKSHI_TOWERS");
        court.setActive(true);
        court.setCreatedAt(Instant.now());
        court = locations.save(court);
    }

    private Order order(String number, OrderStatus status, Consumer<Order> change) {
        Order order = new Order();
        order.setOrderNumber(number);
        order.setUserId(customer.getId());
        order.setLocation(court);
        order.setStatus(status);
        order.setPaymentStatus("PAID");
        order.setPaymentMethod(PaymentMethod.RAZORPAY);
        order.setGrandTotal(new BigDecimal("228.00"));
        order.setCreatedAt(NOW.minusMinutes(20));
        order.setLastStatusChangedAt(NOW.minusMinutes(5));
        change.accept(order);
        return orders.saveAndFlush(order);
    }

    private List<String> shown() {
        return live.forCustomer(customer, NOW).stream().map(LiveOrderResponse::orderNumber).toList();
    }

    @Test
    void showsOnlyOrdersTheCustomerIsWaitingFor() {
        order("placed", OrderStatus.ORDER_PLACED, o -> {});
        order("cooking", OrderStatus.PREPARING, o -> {});
        order("ready", OrderStatus.READY, o -> {});
        order("by-phone", OrderStatus.PREPARING, o -> { o.setUserId(null); o.setPhone(customer.getPhone()); });
        order("pay-at-stall", OrderStatus.ORDER_PLACED, o -> { o.setPaymentStatus("PENDING"); o.setPaymentMethod(PaymentMethod.PAY_AT_STALL); });

        order("collected", OrderStatus.COMPLETED, o -> {});
        order("unpaid-online", OrderStatus.ORDER_PLACED, o -> o.setPaymentStatus("PENDING"));
        order("someone-else", OrderStatus.PREPARING, o -> { o.setUserId(customer.getId() + 1); o.setPhone("+919000000002"); });
        order("forgotten-yesterday", OrderStatus.PREPARING, o -> o.setCreatedAt(NOW.minusHours(20)));
        order("never-collected", OrderStatus.READY, o -> { o.setCreatedAt(NOW.minusHours(5)); o.setLastStatusChangedAt(NOW.minusHours(4)); });

        assertEquals(List.of("placed", "cooking", "ready", "by-phone", "pay-at-stall"), shown());
    }

    @Test
    void preOrderJoinsOnItsPickupDay() {
        Consumer<Order> booked = o -> { o.setPreOrder(true); o.setCreatedAt(NOW.minusDays(2)); o.setLastStatusChangedAt(NOW.minusDays(1)); };
        order("today", OrderStatus.ORDER_PLACED, booked.andThen(o -> o.setScheduledAt(NOW.plusHours(1))));
        order("tomorrow", OrderStatus.ORDER_PLACED, booked.andThen(o -> { o.setCreatedAt(NOW.minusHours(1)); o.setScheduledAt(NOW.plusDays(1)); }));
        order("not-accepted", OrderStatus.PRE_ORDERED, booked.andThen(o -> o.setScheduledAt(NOW.plusHours(1))));
        assertEquals(List.of("today"), shown());
        assertEquals(NOW.plusHours(1), live.forCustomer(customer, NOW).get(0).pickupAt());
    }

    @Test
    void tellsTheCustomerWhenTheStallCancelled() {
        order("by-stall", OrderStatus.CANCELLED, o -> { o.setCancelledAt(NOW.minusMinutes(3)); o.setCancelledBy("admin@broandbro.in"); });
        order("by-customer", OrderStatus.CANCELLED, o -> { o.setCancelledAt(NOW.minusMinutes(3)); o.setCancelledBy("CUSTOMER:" + customer.getId()); });
        order("never-paid", OrderStatus.CANCELLED, o -> { o.setCancelledAt(NOW.minusMinutes(3)); o.setCancelledBy("SYSTEM"); o.setPaymentStatus("PENDING"); });
        order("old-news", OrderStatus.CANCELLED, o -> { o.setCancelledAt(NOW.minusHours(2)); o.setCancelledBy("admin@broandbro.in"); });
        assertEquals(List.of("by-stall"), shown());
    }

    @Test
    void describesTheOrder() {
        Order order = order("MEENAKSHI_TOWERS-20261225-0042", OrderStatus.PREPARING, o -> {});
        MenuItem packet = new MenuItem();
        packet.setName("Oreo");
        packet.setLocation(court);
        packet.setProductType(ProductType.RETAIL_PRODUCT);
        packet.setImageUrl("/images/oreo.webp");
        packet = menu.save(packet);
        OrderItem line = new OrderItem();
        line.setOrderId(order.getId());
        line.setItemId(packet.getId());
        line.setQuantity(2);
        lines.saveAndFlush(line);

        LiveOrderResponse shown = live.forCustomer(customer, NOW).get(0);
        assertEquals("Meenakshi Towers", shown.locationName());
        assertTrue(shown.paid());
        assertEquals(300, shown.secondsInStatus());
        assertEquals(List.of(new LiveOrderResponse.Item("Oreo", 2, "/images/oreo.webp", null, true, false)), shown.items());

        line.setReadyAt(NOW.minusMinutes(1));
        lines.saveAndFlush(line);
        assertTrue(live.forCustomer(customer, NOW).get(0).items().get(0).ready());
    }
}
