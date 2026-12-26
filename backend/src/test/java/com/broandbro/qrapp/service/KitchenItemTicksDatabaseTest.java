package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.*;

import com.broandbro.qrapp.addon.service.AddonService;
import com.broandbro.qrapp.combo.service.ComboCampaignService;
import com.broandbro.qrapp.dto.AdminOrderResponse;
import com.broandbro.qrapp.dto.AdminOrderUpdateRequest;
import com.broandbro.qrapp.entity.*;
import com.broandbro.qrapp.enums.*;
import com.broandbro.qrapp.exception.OrderValidationException;
import com.broandbro.qrapp.promotion.engine.rule.PromotionRuleEngine;
import com.broandbro.qrapp.repository.*;
import com.broandbro.qrapp.time.BusinessTime;
import java.math.BigDecimal;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** The kitchen ticks items off one by one, on a real PostgreSQL. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(OrderService.class)
class KitchenItemTicksDatabaseTest {
    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        String user = System.getenv().getOrDefault("MENU_IMAGE_BATCH_TEST_USER", "postgres");
        String password = System.getenv().getOrDefault("MENU_IMAGE_BATCH_TEST_PASSWORD", "queue_test");
        try (var connection = DriverManager.getConnection(url, user, password); var statement = connection.createStatement()) {
            statement.execute("DROP SCHEMA IF EXISTS item_ticks CASCADE");
            statement.execute("CREATE SCHEMA item_ticks");
        }
        registry.add("spring.datasource.url", () -> url + (url.contains("?") ? "&" : "?") + "currentSchema=item_ticks");
        registry.add("spring.datasource.username", () -> user);
        registry.add("spring.datasource.password", () -> password);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create");
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.properties.hibernate.hbm2ddl.skip_default_import_file", () -> "true");
    }

    @Autowired OrderService service;
    @Autowired OrderRepository orders;
    @Autowired OrderItemRepository lines;
    @Autowired MenuRepository menu;
    @Autowired LocationRepository locations;
    @MockBean OrderNumberGenerator orderNumberGenerator;
    @MockBean PricingService pricingService;
    @MockBean PromotionRuleEngine promotionRuleEngine;
    @MockBean MilestoneCouponService milestoneCouponService;
    @MockBean ComboCampaignService comboCampaignService;
    @MockBean LocationAccessService locationAccessService;
    @MockBean InvoiceService invoiceService;
    @MockBean TaxCalculationService taxCalculationService;
    @MockBean RefundService refundService;
    @MockBean AddonService addonService;
    @MockBean InventoryService inventoryService;
    @MockBean PreOrderScheduleService preOrderScheduleService;

    private Location court;
    private Order order;
    private Long chapathi;
    private Long soda;

    @BeforeEach
    void setUp() {
        court = new Location();
        court.setName("Meenakshi Towers");
        court.setCode("MEENAKSHI_TOWERS");
        court.setActive(true);
        court.setCreatedAt(Instant.now());
        court = locations.save(court);
        order = newOrder("MEENAKSHI_TOWERS-20261225-0001");
        chapathi = line(order, "Chapathi Combo");
        soda = line(order, "Lemon Soda");
    }

    private Order newOrder(String number) {
        Order one = new Order();
        one.setOrderNumber(number);
        one.setLocation(court);
        one.setStatus(OrderStatus.PREPARING);
        one.setPaymentStatus("PAID");
        one.setPaymentMethod(PaymentMethod.WALLET);
        one.setGrandTotal(new BigDecimal("124.00"));
        one.setCreatedAt(BusinessTime.now().minusMinutes(40));
        one.setLastStatusChangedAt(BusinessTime.now().minusMinutes(30));
        return orders.saveAndFlush(one);
    }

    private Long line(Order of, String name) {
        MenuItem dish = new MenuItem();
        dish.setName(name);
        dish.setLocation(court);
        dish = menu.save(dish);
        OrderItem line = new OrderItem();
        line.setOrderId(of.getId());
        line.setItemId(dish.getId());
        line.setQuantity(1);
        line.setSellingPriceSnapshot(new BigDecimal("62.00"));
        return lines.saveAndFlush(line).getId();
    }

    private AdminOrderResponse move(OrderStatus status, String reason) {
        AdminOrderUpdateRequest request = new AdminOrderUpdateRequest();
        request.setStatus(status.name());
        request.setReason(reason);
        return service.updateAdminOrder(order.getId(), request, "kitchen", Optional.empty());
    }

    private static List<String> done(AdminOrderResponse response) {
        return response.getItems().stream().filter(AdminOrderResponse.ItemSummary::isReady).map(AdminOrderResponse.ItemSummary::getName).toList();
    }

    @Test
    void tickingOneItemLeavesTheOrderCooking() {
        AdminOrderResponse response = service.setItemReady(order.getId(), soda, true, Optional.of(List.of(court.getId())));
        assertEquals(List.of("Lemon Soda"), done(response));
        assertEquals(OrderStatus.PREPARING, response.getStatus());
        assertEquals(List.of(), done(service.setItemReady(order.getId(), soda, false, Optional.empty())));
    }

    @Test
    void readyFinishesEveryItemAndSendingBackStartsAgain() {
        service.setItemReady(order.getId(), soda, true, Optional.empty());
        AdminOrderResponse ready = move(OrderStatus.READY, null);
        assertEquals(2, done(ready).size());
        assertFalse(ready.isDelayed(), "ready food waits for the customer; it is not late");
        assertEquals(List.of(), done(move(OrderStatus.PREPARING, "Item preparation issue")));
    }

    private AdminOrderResponse take(OrderStatus status, String reason, boolean takesPayment) {
        AdminOrderUpdateRequest request = new AdminOrderUpdateRequest();
        request.setStatus(status.name());
        request.setReason(reason);
        return service.updateAdminOrder(order.getId(), request, "admin", Optional.empty(), takesPayment);
    }

    private void unpaid(PaymentMethod method) {
        order.setPaymentMethod(method);
        order.setPaymentStatus("PENDING");
        order.setStatus(OrderStatus.READY);
        order = orders.saveAndFlush(order);
    }

    @Test
    void aStallOrderIsPaidWhenTheAdminMarksItCollected() {
        unpaid(PaymentMethod.PAY_AT_STALL);
        AdminOrderResponse collected = take(OrderStatus.COMPLETED, null, true);
        assertEquals(OrderStatus.COMPLETED, collected.getStatus());
        assertEquals("PAID", collected.getPaymentStatus());
        assertEquals("PENDING", take(OrderStatus.READY, "incorrect_advancement", true).getPaymentStatus(), "a wrong tap takes the payment back");
    }

    @Test
    void aPaymentRecordedBeforeTheHandOverStaysWhenItIsTakenBack() {
        unpaid(PaymentMethod.PAY_AT_STALL);
        AdminOrderUpdateRequest pay = new AdminOrderUpdateRequest();
        pay.setPaymentStatus("PAID");
        service.updateAdminOrder(order.getId(), pay, "admin", Optional.empty(), true);
        take(OrderStatus.COMPLETED, null, true);
        assertEquals("PAID", take(OrderStatus.READY, "incorrect_advancement", true).getPaymentStatus());
    }

    @Test
    void kitchenStaffAndUnpaidOnlineOrdersCannotSkipThePayment() {
        unpaid(PaymentMethod.PAY_AT_STALL);
        assertThrows(OrderValidationException.class, () -> take(OrderStatus.COMPLETED, null, false));
        unpaid(PaymentMethod.RAZORPAY);
        assertThrows(OrderValidationException.class, () -> take(OrderStatus.COMPLETED, null, true));
    }

    @Test
    void refusesWhatTheKitchenMayNotTick() {
        assertThrows(AccessDeniedException.class, () -> service.setItemReady(order.getId(), soda, true, Optional.of(List.of(court.getId() + 1))));
        Order other = newOrder("MEENAKSHI_TOWERS-20261225-0002");
        assertThrows(IllegalArgumentException.class, () -> service.setItemReady(other.getId(), chapathi, true, Optional.empty()));
        move(OrderStatus.READY, null);
        assertThrows(OrderValidationException.class, () -> service.setItemReady(order.getId(), chapathi, false, Optional.empty()));
    }
}
