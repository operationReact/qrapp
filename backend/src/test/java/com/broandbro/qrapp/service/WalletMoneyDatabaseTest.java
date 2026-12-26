package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.dto.CreateRazorpayOrderRequest;
import com.broandbro.qrapp.dto.VerifyPaymentRequest;
import com.broandbro.qrapp.entity.Order;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.enums.PaymentMethod;
import com.broandbro.qrapp.enums.TransactionStatus;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.exception.InsufficientBalanceException;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.repository.RazorpayPaymentChecks;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.repository.WalletTransactionRepository;
import com.broandbro.qrapp.service.RazorpayService.OrderPayment;
import com.broandbro.qrapp.time.BusinessTime;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.IntConsumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Real PostgreSQL and real commits: these are the ways a wallet can lose or invent money. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({WalletService.class, RazorpayPaymentChecks.class})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class WalletMoneyDatabaseTest {
    private static boolean migrated;

    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        String user = System.getenv().getOrDefault("MENU_IMAGE_BATCH_TEST_USER", "postgres");
        String password = System.getenv().getOrDefault("MENU_IMAGE_BATCH_TEST_PASSWORD", "queue_test");
        try (var connection = DriverManager.getConnection(url, user, password); var statement = connection.createStatement()) {
            statement.execute("DROP SCHEMA IF EXISTS wallet_money CASCADE");
            statement.execute("CREATE SCHEMA wallet_money");
        }
        registry.add("spring.datasource.url", () -> url + (url.contains("?") ? "&" : "?") + "currentSchema=wallet_money");
        registry.add("spring.datasource.username", () -> user);
        registry.add("spring.datasource.password", () -> password);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create");
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.properties.hibernate.hbm2ddl.skip_default_import_file", () -> "true");
    }

    @Autowired WalletService wallets;
    @Autowired RazorpayPaymentChecks checks;
    @Autowired WalletTransactionRepository transactions;
    @Autowired OrderRepository orders;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate db;
    @MockBean RazorpayService razorpay;
    @MockBean AppSettingService settings;

    private final OrderService orderService = mock(OrderService.class);
    private RazorpayReconciliationService reconciliation;
    private User customer;

    @BeforeEach
    void setUp() throws Exception {
        customer = customer();
        if (!migrated) {
            // A top-up left open before this migration must be picked up by it.
            wallets.recordPendingPhonePeTopUp(customer(), new BigDecimal("300.00"), "order_old");
            db.execute(new String(new ClassPathResource("db/migration/V203__wallet_safety.sql").getInputStream().readAllBytes(), StandardCharsets.UTF_8));
            migrated = true;
            assertEquals(List.of("order_old"), checks.due(5).stream().map(RazorpayPaymentChecks.Check::providerOrderId).toList());
            checks.done("order_old");
        }
        when(settings.getWalletMinTopUp()).thenReturn(new BigDecimal("100"));
        when(razorpay.isEnabled()).thenReturn(true);
        reconciliation = new RazorpayReconciliationService(checks, razorpay, wallets, orderService, orders);
    }

    private User customer() {
        return users.save(User.builder().phone(UUID.randomUUID().toString().substring(0, 18)).password("x").role(UserRole.CUSTOMER)
                .isAdmin(false).isSuperUser(false).termsAccepted(false).build());
    }

    private String topUp(long rupees) {
        String id = "order_" + UUID.randomUUID().toString().replace("-", "");
        when(razorpay.createOrder(anyLong(), any(), any())).thenReturn(id);
        CreateRazorpayOrderRequest request = new CreateRazorpayOrderRequest();
        request.setAmount(rupees);
        wallets.createRazorpayOrder(customer, request);
        return id;
    }

    private void fund(long rupees) { wallets.completeRazorpayTopUp(topUp(rupees), "pay_" + UUID.randomUUID(), rupees * 100); }

    private void assertBalance(String expected) {
        assertEquals(0, new BigDecimal(expected).compareTo(wallets.getBalance(customer).getBalance()), () -> "balance " + wallets.getBalance(customer).getBalance());
        // The balance always equals the history.
        assertEquals(0, wallets.getBalance(customer).getBalance().compareTo(db.queryForObject("""
                SELECT COALESCE(SUM(CASE WHEN t.type = 'CREDIT' THEN t.amount ELSE -t.amount END), 0)
                FROM wallet_transactions t JOIN wallets w ON w.id = t.wallet_id WHERE w.user_id = ? AND t.status = 'SUCCESS'
                """, BigDecimal.class, customer.getId())));
    }

    private int together(int count, IntConsumer work) throws Exception {
        AtomicInteger succeeded = new AtomicInteger();
        CountDownLatch start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(count);
        try {
            List<Future<?>> running = new ArrayList<>();
            for (int i = 0; i < count; i++) {
                int n = i;
                running.add(pool.submit(() -> { start.await(); work.accept(n); succeeded.incrementAndGet(); return null; }));
            }
            start.countDown();
            for (Future<?> one : running) try { one.get(); } catch (java.util.concurrent.ExecutionException ignored) { /* counted by its absence */ }
        } finally {
            pool.shutdownNow();
        }
        return succeeded.get();
    }

    @Test
    void ordersPlacedTogetherCannotSpendTheSameMoney() throws Exception {
        fund(100);
        assertEquals(1, together(6, n -> wallets.payForOrder(customer, 1000L + n, new BigDecimal("80.00"))));
        assertBalance("20.00");
        assertThrows(InsufficientBalanceException.class, () -> wallets.payForOrder(customer, 1100L, new BigDecimal("20.01")));
        wallets.payForOrder(customer, 1101L, BigDecimal.ZERO);
        assertBalance("20.00");
    }

    @Test
    void appWebhookAndCheckerTogetherCreditATopUpOnce() throws Exception {
        String id = topUp(500);
        assertEquals(6, together(6, n -> wallets.completeRazorpayTopUp(id, "pay_same", 50000L)));
        assertBalance("500.00");
    }

    @Test
    void paymentsAndTopUpsTogetherLoseNothing() throws Exception {
        fund(1000);
        List<String> open = List.of(topUp(100), topUp(200), topUp(300));
        assertEquals(6, together(6, n -> {
            if (n < 3) wallets.completeRazorpayTopUp(open.get(n), "pay_" + n + customer.getId(), null);
            else wallets.payForOrder(customer, 2000L + n, new BigDecimal("50.50"));
        }));
        assertBalance("1448.50");
    }

    @Test
    void anOrderIsRefundedOnce() {
        fund(200);
        wallets.payForOrder(customer, 3001L, new BigDecimal("150.75"));
        assertEquals("wallet_refund_order_3001", wallets.creditOrderRefund(customer, 3001L, new BigDecimal("150.75")));
        assertThrows(DataIntegrityViolationException.class, () -> wallets.creditOrderRefund(customer, 3001L, new BigDecimal("150.75")));
        assertBalance("200.00");
        assertEquals(0, new BigDecimal("150.75").compareTo(wallets.getOverview(customer).totalRefunded()));
        assertEquals(1, wallets.getTransactions(customer, "REFUND", PageRequest.of(0, 10)).getTotalElements());
        assertEquals(1, wallets.getTransactions(customer, "SPENT", PageRequest.of(0, 10)).getTotalElements());
        assertEquals(1, wallets.getTransactions(customer, "ADDED", PageRequest.of(0, 10)).getTotalElements());
        assertEquals(3, wallets.getTransactions(customer, "ALL", PageRequest.of(0, 10)).getTotalElements());
    }

    @Test
    void aClosedAppStillGetsItsMoney() {
        String id = topUp(500);
        db.update("UPDATE razorpay_payment_checks SET next_check_at = now() WHERE provider_order_id = ?", id);
        when(razorpay.orderPayments(id)).thenThrow(new IllegalStateException("offline"));
        reconciliation.sweep();
        assertBalance("0");
        db.update("UPDATE razorpay_payment_checks SET next_check_at = now() WHERE provider_order_id = ?", id);
        reset(razorpay);
        when(razorpay.isEnabled()).thenReturn(true);
        when(razorpay.orderPayments(id)).thenReturn(List.of(new OrderPayment("pay_a", "failed", 50000, 0), new OrderPayment("pay_b" + id, "captured", 50000, 0)));
        reconciliation.sweep();
        assertBalance("500.00");
        assertFalse(checks.mayAskNow(id), "settled payments are no longer checked");
    }

    @Test
    void abandonedAndReturnedTopUpsAreClosedButALatePaymentStillCounts() {
        String abandoned = topUp(500), returned = topUp(400), wrong = topUp(300);
        db.update("UPDATE razorpay_payment_checks SET next_check_at = now(), created_at = now() - interval '40 minutes' WHERE provider_order_id = ANY (ARRAY[?, ?, ?])", abandoned, returned, wrong);
        when(razorpay.orderPayments(abandoned)).thenReturn(List.of());
        when(razorpay.orderPayments(returned)).thenReturn(List.of(new OrderPayment("pay_r", "refunded", 40000, 40000)));
        when(razorpay.orderPayments(wrong)).thenReturn(List.of(new OrderPayment("pay_w", "captured", 100, 0)));
        reconciliation.sweep();
        for (String id : List.of(abandoned, returned, wrong)) assertEquals(TransactionStatus.FAILED, wallets.topUpStatus(customer, id));
        assertBalance("0");
        wallets.completeRazorpayTopUp(abandoned, "pay_late", 50000L);
        assertBalance("500.00");
    }

    private Order order(String razorpayId, int minutesAgo, PaymentMethod method, OrderStatus status) {
        Order order = new Order();
        order.setUserId(customer.getId());
        order.setStatus(status);
        order.setPaymentStatus("PENDING");
        order.setPaymentMethod(method);
        order.setRazorpayOrderId(razorpayId);
        order.setCreatedAt(BusinessTime.now().minusMinutes(minutesAgo));
        return orders.save(order);
    }

    @Test
    void forgottenUnpaidOrdersAreAskedAboutOnceMoreThenClosedOrSentToTheKitchen() {
        Order unpaid = order("order_unpaid", 3000, PaymentMethod.RAZORPAY, OrderStatus.ORDER_PLACED), paid = order("order_paid", 3000, PaymentMethod.RAZORPAY, OrderStatus.PRE_ORDERED);
        Order paying = order("order_paying", 3000, PaymentMethod.RAZORPAY, OrderStatus.ORDER_PLACED), fresh = order("order_fresh", 5, PaymentMethod.RAZORPAY, OrderStatus.ORDER_PLACED);
        order(null, 3000, PaymentMethod.PAY_AT_STALL, OrderStatus.ORDER_PLACED);
        order("order_closed", 3000, PaymentMethod.RAZORPAY, OrderStatus.CANCELLED);
        checks.track("order_fresh", RazorpayPaymentChecks.ORDER);
        db.update("UPDATE razorpay_payment_checks SET next_check_at = now() WHERE provider_order_id = 'order_fresh'");
        when(razorpay.orderPayments("order_unpaid")).thenReturn(List.of(new OrderPayment("pay_no", "failed", 9900, 0)));
        when(razorpay.orderPayments("order_fresh")).thenReturn(List.of());
        when(razorpay.orderPayments("order_paid")).thenReturn(List.of(new OrderPayment("pay_yes", "captured", 9900, 0)));
        when(razorpay.orderPayments("order_paying")).thenReturn(List.of(new OrderPayment("pay_wait", "authorized", 9900, 0)));
        reconciliation.pickUpForgottenOrders();
        reconciliation.pickUpForgottenOrders();
        reconciliation.sweep();
        verify(orderService).cancelUnpaidOrder(eq(unpaid.getId()), anyString());
        verify(orderService).markOrderPaidByRazorpayOrderId("order_paid", "pay_yes");
        verify(orderService, never()).cancelUnpaidOrder(eq(paid.getId()), anyString());
        verify(orderService, never()).cancelUnpaidOrder(eq(paying.getId()), anyString());
        verify(orderService, never()).cancelUnpaidOrder(eq(fresh.getId()), anyString());
        verify(razorpay, never()).orderPayments("order_closed");
        verifyNoMoreInteractions(orderService);
        assertTrue(checks.mayAskNow("order_unpaid"), "a late payment is still looked for");
    }

    @Test
    void theAppCannotClaimMoneyThatDidNotArriveOrIsSomeoneElses() {
        String id = topUp(500);
        VerifyPaymentRequest request = new VerifyPaymentRequest();
        request.setRazorpayOrderId(id);
        request.setRazorpayPaymentId("pay_v");
        request.setRazorpaySignature("bad");
        assertThrows(IllegalArgumentException.class, () -> reconciliation.confirmTopUp(customer, request));
        when(razorpay.verifySignature(id, "pay_v", "good")).thenReturn(true);
        request.setRazorpaySignature("good");
        when(razorpay.orderPayments(id)).thenReturn(List.of(new OrderPayment("pay_v", "authorized", 50000, 0)));
        assertEquals(TransactionStatus.PENDING, reconciliation.confirmTopUp(customer, request));
        assertBalance("0");
        assertThrows(IllegalArgumentException.class, () -> reconciliation.refreshTopUp(customer(), id));
        db.update("UPDATE razorpay_payment_checks SET last_checked_at = NULL WHERE provider_order_id = ?", id);
        when(razorpay.orderPayments(id)).thenReturn(List.of(new OrderPayment("pay_v", "captured", 50000, 0)));
        assertEquals(TransactionStatus.SUCCESS, reconciliation.refreshTopUp(customer, id));
        assertEquals(TransactionStatus.SUCCESS, reconciliation.confirmTopUp(customer, request));
        assertBalance("500.00");
    }

    @Test
    void aNewCustomerSeesAnEmptyWallet() {
        assertBalance("0");
        assertEquals(0, wallets.getOverview(customer()).balance().signum());
        assertThrows(IllegalArgumentException.class, () -> wallets.validateTopUpAmount(99L));
        assertThrows(IllegalArgumentException.class, () -> wallets.validateTopUpAmount(100001L));
    }
}
