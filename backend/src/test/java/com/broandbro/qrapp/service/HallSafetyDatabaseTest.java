package com.broandbro.qrapp.service;

import com.broandbro.qrapp.dto.happiness.HallOfHappinessPhotoResponse;
import com.broandbro.qrapp.entity.HallOfHappinessPhoto;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.enums.HallOfHappinessConsentStatus;
import com.broandbro.qrapp.enums.HallOfHappinessPhotoStatus;
import com.broandbro.qrapp.enums.HallOfHappinessSourceType;
import com.broandbro.qrapp.repository.HallOfHappinessPhotoRepository;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.storage.ImageStorageService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.domain.PageImpl;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Runs the real migration and SQL against PostgreSQL. */
@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class HallSafetyDatabaseTest {
    private static final String ASHA = "+919000000001";
    private JdbcTemplate root;
    private JdbcTemplate db;
    private String schema;
    private HallSafetyService service;
    private final HallOfHappinessPhotoRepository photos = mock(HallOfHappinessPhotoRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final SupportTicketService support = mock(SupportTicketService.class);
    private final ImageStorageService images = mock(ImageStorageService.class);

    @BeforeEach
    void setUp() {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        schema = "hall_safety_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE SCHEMA " + schema);
        var ds = new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, "postgres", "queue_test");
        db = new JdbcTemplate(ds);
        db.execute("CREATE TABLE users(id BIGINT PRIMARY KEY, phone TEXT)");
        db.execute("CREATE TABLE hall_of_happiness_photos(id BIGINT PRIMARY KEY, customer_id BIGINT)");
        db.execute("CREATE TABLE hall_of_happiness_submissions(id BIGINT PRIMARY KEY, customer_id BIGINT, title TEXT)");
        db.execute("CREATE TABLE wall_likes(post_id BIGINT, user_id BIGINT)");
        db.execute("CREATE TABLE wall_views(post_id BIGINT, user_id BIGINT)");
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V204__photo_blocks_and_apple_tokens.sql")).execute(ds);
        db.update("INSERT INTO users VALUES (1, ?), (2, '+919000000002'), (3, '+919000000003')", ASHA);
        db.execute("INSERT INTO hall_of_happiness_photos VALUES (10, 2), (11, 2), (12, 3), (13, NULL)");
        when(users.findByPhone(ASHA)).thenReturn(Optional.of(User.builder().id(1L).phone(ASHA).build()));
        when(support.createPhotoReport(any(), anyLong(), any(), any())).thenReturn(true);
        service = new HallSafetyService(photos, users, support, images, db);
    }

    @AfterEach
    void tearDown() {
        root.execute("DROP SCHEMA " + schema + " CASCADE");
    }

    private HallOfHappinessPhoto photo(long id, long owner) {
        HallOfHappinessPhoto photo = HallOfHappinessPhoto.builder().id(id).customerId(owner)
                .sourceType(HallOfHappinessSourceType.CUSTOMER).status(HallOfHappinessPhotoStatus.PUBLISHED)
                .consentStatus(HallOfHappinessConsentStatus.GRANTED).imageUrl("full-" + id).thumbnailUrl("thumb-" + id)
                .caption("Party").build();
        when(photos.findById(id)).thenReturn(Optional.of(photo));
        return photo;
    }

    private List<Long> visibleTo(String phone) {
        var feed = new PageImpl<>(List.of(photo(10, 2), photo(11, 2), photo(12, 3)).stream()
                .map(HallOfHappinessPhotoResponse::forCustomer).toList());
        return service.withoutBlocked(feed, phone).map(HallOfHappinessPhotoResponse::id).getContent();
    }

    @Test
    void blockingHidesEveryPhotoFromThatPersonForThisCustomerOnly() {
        photo(10, 2);
        service.block(10L, ASHA);
        service.block(10L, ASHA);
        assertThat(visibleTo(ASHA)).containsExactly(12L);
        assertThat(visibleTo("+919000000003")).containsExactly(10L, 11L, 12L);
        assertThat(visibleTo(null)).containsExactly(10L, 11L, 12L);
        assertThat(service.blockedCount(ASHA)).isEqualTo(1);
        verify(support, times(1)).createPhotoReport(any(), eq(10L), any(), contains("blocked"));

        service.unblockAll(ASHA);
        assertThat(visibleTo(ASHA)).containsExactly(10L, 11L, 12L);
    }

    @Test
    void reportsNeedAReasonAndAnotherPersonsPublishedPhoto() {
        photo(10, 2);
        photo(20, 1);
        photo(21, 2).setStatus(HallOfHappinessPhotoStatus.UNPUBLISHED);
        service.report(10L, ASHA, "SPAM");
        verify(support).createPhotoReport(any(), eq(10L), any(), contains("spam"));
        assertThatThrownBy(() -> service.report(10L, ASHA, "nope")).hasMessageContaining("Choose a reason");
        assertThatThrownBy(() -> service.report(20L, ASHA, "SPAM")).hasMessageContaining("your own photo");
        assertThatThrownBy(() -> service.report(21L, ASHA, "SPAM")).hasMessageContaining("no longer available");
    }

    @Test
    void deletingAnAccountTakesDownItsPhotosAndBlocks() {
        HallOfHappinessPhoto shared = photo(10, 2);
        when(photos.findAllByCustomerId(2L)).thenReturn(List.of(shared));
        doThrow(new RuntimeException("storage down")).when(images).deleteImageByUrl("full-10");
        service.block(10L, ASHA);

        service.removeEverythingFrom(2L);

        assertThat(shared.getStatus()).isEqualTo(HallOfHappinessPhotoStatus.REMOVED);
        assertThat(shared.getCaption()).isNull();
        verify(images).deleteImageByUrl("thumb-10");
        assertThat(service.blockedCount(ASHA)).isZero();
    }

    @Test
    void appleTokenIsKeptOncePerCustomerAndTakenOnce() throws Exception {
        var generator = java.security.KeyPairGenerator.getInstance("EC");
        generator.initialize(new java.security.spec.ECGenParameterSpec("secp256r1"));
        var pair = generator.generateKeyPair();
        String p8 = "-----BEGIN PRIVATE KEY-----\n" + java.util.Base64.getMimeEncoder().encodeToString(pair.getPrivate().getEncoded()) + "\n-----END PRIVATE KEY-----";
        var tokens = new AppleTokenService("TEAM123456", "KEY1234567", p8, "", db);
        assertThat(tokens.enabled()).isTrue();
        var jwt = com.nimbusds.jwt.SignedJWT.parse(tokens.clientSecret("in.broandbro.signin"));
        assertThat(jwt.verify(new com.nimbusds.jose.crypto.ECDSAVerifier((java.security.interfaces.ECPublicKey) pair.getPublic()))).isTrue();
        assertThat(jwt.getJWTClaimsSet().getIssuer()).isEqualTo("TEAM123456");

        tokens.save(1L, new AppleTokenService.AppleToken("in.broandbro.signin", "first"));
        tokens.save(1L, new AppleTokenService.AppleToken("in.broandbro.signin", "second"));
        assertThat(tokens.take(1L)).get().extracting(AppleTokenService.AppleToken::refreshToken).isEqualTo("second");
        assertThat(tokens.take(1L)).isEmpty();

        var off = new AppleTokenService("", "", "REPLACE_ME", "", db);
        assertThat(off.enabled()).isFalse();
        assertThat(off.exchangeCode("code", "in.broandbro.signin")).isEmpty();
    }
}
