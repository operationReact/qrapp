package com.broandbro.qrapp.promotion.service;

import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.Order;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserMilestone;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.enums.PaymentMethod;
import com.broandbro.qrapp.promotion.dto.PromotionResults;
import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.entity.PromotionUsage;
import com.broandbro.qrapp.promotion.enums.PromoType;
import com.broandbro.qrapp.promotion.repository.PromotionRepository;
import com.broandbro.qrapp.promotion.repository.PromotionUsageRepository;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.time.BusinessTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.math.BigDecimal;
import java.sql.DriverManager;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/** The figures on the Promotions page, on a real PostgreSQL. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(PromotionResultsService.class)
class AdminPromotionResultsDatabaseTest {
    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        String user = System.getenv().getOrDefault("MENU_IMAGE_BATCH_TEST_USER", "postgres");
        String password = System.getenv().getOrDefault("MENU_IMAGE_BATCH_TEST_PASSWORD", "queue_test");
        try (var connection = DriverManager.getConnection(url, user, password); var statement = connection.createStatement()) {
            statement.execute("DROP SCHEMA IF EXISTS promotion_results CASCADE");
            statement.execute("CREATE SCHEMA promotion_results");
        }
        registry.add("spring.datasource.url", () -> url + (url.contains("?") ? "&" : "?") + "currentSchema=promotion_results");
        registry.add("spring.datasource.username", () -> user);
        registry.add("spring.datasource.password", () -> password);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create");
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.properties.hibernate.hbm2ddl.skip_default_import_file", () -> "true");
    }

    @Autowired TestEntityManager em;
    @Autowired PromotionResultsService service;
    @Autowired OrderRepository orders;
    @Autowired PromotionRepository promotions;
    @Autowired PromotionUsageRepository usage;

    private final LocalDateTime now = BusinessTime.now();
    private Location towers, palni;
    private User asha, ravi;
    private Promotion reward, automatic;

    @BeforeEach
    void someOrders() {
        towers = court("TOWERS"); palni = court("PALNI");
        asha = customer("9000000001", "Asha"); ravi = customer("9000004321", null);
        reward = em.persist(Promotion.builder().code("ASHA500").title("Reward").promoType(PromoType.COUPON_CODE).totalUsageLimit(1).build());
        automatic = em.persist(Promotion.builder().title("No code").promoType(PromoType.AUTOMATIC_DISCOUNT).build());
        order("T-1", asha, towers, OrderStatus.COMPLETED, "PAID", PaymentMethod.WALLET, 520, now.minusDays(9));
        use(reward, asha, order("T-2", asha, towers, OrderStatus.COMPLETED, "PENDING", PaymentMethod.PAY_AT_STALL, 95, now.minusDays(3)), 5);
        order("P-1", ravi, palni, OrderStatus.COMPLETED, "PAID", PaymentMethod.RAZORPAY, 200, now.minusDays(60));
        use(automatic, ravi, order("T-3", ravi, towers, OrderStatus.CANCELLED, "PAID", PaymentMethod.WALLET, 100, now.minusDays(2)), 20);
        order("P-2", ravi, palni, OrderStatus.ORDER_PLACED, "PENDING", PaymentMethod.RAZORPAY, 300, now.minusDays(1));
        em.persist(UserMilestone.builder().userId(asha.getId()).milestoneAmount(new BigDecimal("500")).couponCode("ASHA500")
                .lifetimeSpendAtAward(new BigDecimal("520")).awardedAt(now.minusDays(9)).build());
        em.flush();
        em.clear();
    }

    @Test
    void onlyRealOrdersAreCounted() {
        PromotionResults all = service.results(Optional.empty());
        assertThat(all.orders().count()).isEqualTo(2);
        assertThat(all.orders().sales()).isEqualByComparingTo("615");
        assertThat(all.orders().withOffer()).isEqualTo(1);
        assertThat(all.orders().offerSales()).isEqualByComparingTo("95");
        assertThat(all.orders().given()).isEqualByComparingTo("5");
        assertThat(all.customers()).isEqualTo(new PromotionResults.Customers(2, 1, 0, 1));
        assertThat(all.offers()).extracting(PromotionResults.Offer::promotionId).containsExactly(reward.getId());
        assertThat(all.uses()).extracting(PromotionResults.Use::status).containsExactly("CANCELLED", "COUNTED");
        assertThat(all.uses().get(0).customer()).isEqualTo("Customer ending 4321");
        PromotionResults.Reward earned = all.rewards().get(0);
        assertThat(earned.usedOnOrder()).isEqualTo("T-2");
        assertThat(earned.completedSpend()).isEqualByComparingTo("615");
    }

    @Test
    void aFoodCourtSeesItsOwnCustomersOnly() {
        PromotionResults one = service.results(Optional.of(List.of(palni.getId())));
        assertThat(one.orders().count()).isZero();
        assertThat(one.customers()).isEqualTo(new PromotionResults.Customers(1, 0, 0, 1));
        assertThat(one.rewards()).isEmpty();
        assertThat(one.uses()).isEmpty();
        assertThat(service.results(Optional.of(List.of())).customers().total()).isZero();
    }

    @Test
    void aCancelledOrderGivesItsUseBack() {
        assertThat(usage.countByPromotionId(reward.getId())).isEqualTo(1);
        assertThat(usage.countByPromotionId(automatic.getId())).isZero();
        assertThat(usage.countByPromotionIdAndUserId(automatic.getId(), ravi.getId())).isZero();
        assertThat(usage.existsByPromotionId(automatic.getId())).isTrue();
        assertThat(orders.countPlacedByUserId(ravi.getId())).isEqualTo(1);
        assertThat(orders.findLastPlacedAtByUserId(ravi.getId())).hasValueSatisfying(at -> assertThat(at.toLocalDate()).isEqualTo(now.minusDays(60).toLocalDate()));
        assertThat(promotions.findActiveAutomatic(now)).extracting(Promotion::getId).containsExactly(automatic.getId());
    }

    private Location court(String code) {
        Location l = new Location();
        l.setName(code); l.setCode(code); l.setActive(true); l.setCreatedAt(Instant.now());
        return em.persist(l);
    }

    private User customer(String phone, String name) {
        User u = new User();
        u.setPhone(phone); u.setName(name); u.setPassword("x");
        return em.persist(u);
    }

    private Order order(String number, User by, Location at, OrderStatus status, String paid, PaymentMethod method, int total, LocalDateTime when) {
        Order o = new Order();
        o.setOrderNumber(number); o.setUserId(by.getId()); o.setLocation(at); o.setStatus(status); o.setPaymentStatus(paid);
        o.setPaymentMethod(method); o.setGrandTotal(BigDecimal.valueOf(total)); o.setCreatedAt(when);
        return em.persist(o);
    }

    private void use(Promotion p, User by, Order on, int saved) {
        em.persist(PromotionUsage.builder().promotionId(p.getId()).userId(by.getId()).orderId(on.getId()).promotionCode(p.getCode())
                .discountAmount(BigDecimal.valueOf(saved)).orderSubtotal(on.getGrandTotal()).build());
    }
}
