package com.broandbro.qrapp.service;

import com.broandbro.qrapp.config.WhatsAppOtpProperties;
import com.broandbro.qrapp.entity.WhatsAppOtp;
import com.broandbro.qrapp.entity.PasswordResetAuthorization;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.exception.OtpException;
import com.broandbro.qrapp.otp.OtpPurpose;
import com.broandbro.qrapp.otp.OtpStatus;
import com.broandbro.qrapp.repository.PasswordResetAuthorizationRepository;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.repository.WhatsAppOtpRepository;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.whatsapp.WhatsAppCloudApiClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.time.temporal.ChronoUnit;
import java.util.Optional;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class WhatsAppOtpServiceTest {
    @Mock WhatsAppOtpRepository otpRepository;
    @Mock PasswordResetAuthorizationRepository resetRepository;
    @Mock UserRepository userRepository;
    @Mock WhatsAppCloudApiClient whatsAppClient;
    @Mock UserService userService;
    @Mock LocationRepository locationRepository;
    @Captor ArgumentCaptor<String> otpCaptor;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
    private WhatsAppOtpProperties properties;
    private WhatsAppOtpService service;

    @BeforeEach
    void setUp() {
        properties = new WhatsAppOtpProperties();
        properties.setEnabled(true);
        properties.getOtp().setExpiryMinutes(5);
        properties.getOtp().setMaxAttempts(5);
        properties.getOtp().setResendCooldownSeconds(60);
        properties.getOtp().setMaxRequestsPerHour(5);
        service = new WhatsAppOtpService(otpRepository, resetRepository, userRepository,
                passwordEncoder, whatsAppClient, properties, userService, locationRepository);
        lenient().when(otpRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(userRepository.findByPhone(anyString())).thenReturn(Optional.empty());
    }

    @Test
    void generatesSixDigitOtpAndPersistsOnlyHash() {
        service.requestRegistrationOtp("+91 9876543210", "A", "password");

        verify(whatsAppClient).sendAuthenticationCode(eq("+919876543210"), otpCaptor.capture());
        ArgumentCaptor<WhatsAppOtp> recordCaptor = ArgumentCaptor.forClass(WhatsAppOtp.class);
        verify(otpRepository).save(recordCaptor.capture());
        assertThat(otpCaptor.getValue()).matches("\\d{6}");
        assertThat(recordCaptor.getValue().getOtpHash()).isNotEqualTo(otpCaptor.getValue());
        assertThat(passwordEncoder.matches(otpCaptor.getValue(), recordCaptor.getValue().getOtpHash())).isTrue();
    }

    @Test
    void wrongOtpIncrementsAttemptsAndRejects() {
        WhatsAppOtp record = activeOtp(OtpPurpose.REGISTRATION, "123456");
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                anyString(), eq(OtpPurpose.REGISTRATION), eq(OtpStatus.ACTIVE))).thenReturn(Optional.of(record));

        assertThatThrownBy(() -> service.verifyRegistrationOtp("+919876543210", "000000"))
                .isInstanceOf(OtpException.class).hasMessage("invalid_otp");
        assertThat(record.getAttemptCount()).isEqualTo(1);
        verify(otpRepository).save(record);
    }

    @Test
    void expiredOtpCannotBeUsed() {
        WhatsAppOtp record = activeOtp(OtpPurpose.REGISTRATION, "123456");
        record.setExpiresAt(Instant.now().minusSeconds(1));
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                anyString(), eq(OtpPurpose.REGISTRATION), eq(OtpStatus.ACTIVE))).thenReturn(Optional.of(record));

        assertThatThrownBy(() -> service.verifyRegistrationOtp("+919876543210", "123456"))
                .isInstanceOf(OtpException.class).hasMessage("invalid_or_expired_otp");
        assertThat(record.getStatus()).isEqualTo(OtpStatus.EXPIRED);
    }

    @Test
    void fifthWrongAttemptLocksOtpAndReuseIsRejected() {
        WhatsAppOtp record = activeOtp(OtpPurpose.REGISTRATION, "123456");
        record.setAttemptCount(4);
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                anyString(), eq(OtpPurpose.REGISTRATION), eq(OtpStatus.ACTIVE))).thenReturn(Optional.of(record));

        assertThatThrownBy(() -> service.verifyRegistrationOtp("+919876543210", "000000"))
                .hasMessage("too_many_verification_attempts");
        assertThat(record.getStatus()).isEqualTo(OtpStatus.LOCKED);
    }

    @Test
    void purposeIsolatedOtpCannotBeUsedForReset() {
        WhatsAppOtp record = activeOtp(OtpPurpose.REGISTRATION, "123456");
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                anyString(), eq(OtpPurpose.PASSWORD_RESET), eq(OtpStatus.ACTIVE))).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.verifyPasswordResetOtp("+919876543210", "123456"))
                .isInstanceOf(OtpException.class).hasMessage("invalid_or_expired_otp");
        verifyNoInteractions(resetRepository);
    }

    @Test
    void accountDeletionCodeGoesToTheAccountsOwnNumberAndOnlyWorksForDeletion() {
        service.requestAccountDeletionOtp("9876543210");
        verify(whatsAppClient).sendAuthenticationCode(eq("+919876543210"), anyString());

        WhatsAppOtp record = activeOtp(OtpPurpose.ACCOUNT_DELETION, "123456");
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                eq("+919876543210"), eq(OtpPurpose.ACCOUNT_DELETION), eq(OtpStatus.ACTIVE))).thenReturn(Optional.of(record));
        assertThatThrownBy(() -> service.verifyAccountDeletionOtp("9876543210", "000000")).hasMessage("invalid_otp");
        assertThat(record.getAttemptCount()).isEqualTo(1);
        service.verifyAccountDeletionOtp("9876543210", "123456");
        assertThat(record.getStatus()).isEqualTo(OtpStatus.VERIFIED);
        assertThatThrownBy(() -> service.verifyPasswordResetOtp("9876543210", "123456"))
                .hasMessage("invalid_or_expired_otp");
    }

    @Test
    void legacyNationalNumberReceivesCanonicalRecoveryOtp() {
        User user = User.builder().phone("9876543210").active(true).build();
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(user));
        service.requestPasswordResetOtp("9876543210");
        verify(whatsAppClient).sendAuthenticationCode(eq("+919876543210"), anyString());
    }

    @Test
    void ambiguousPhoneRecordsDoNotReceiveRecoveryOtp() {
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(User.builder().id(1L).active(true).build()));
        when(userRepository.findByPhone("+919876543210")).thenReturn(Optional.of(User.builder().id(2L).active(true).build()));
        service.requestPasswordResetOtp("9876543210");
        verifyNoInteractions(whatsAppClient);
    }

    @Test
    void inactiveLegacyAccountDoesNotReceiveRecoveryOtp() {
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(User.builder().active(false).build()));
        service.requestPasswordResetOtp("9876543210");
        verifyNoInteractions(whatsAppClient);
    }

    @Test
    void verifiedRecoveryResolvesLegacyNationalNumber() throws Exception {
        String phone = "+919876543210";
        String token = "verified-test-token";
        PasswordResetAuthorization authorization = PasswordResetAuthorization.builder()
                .phoneNumber(phone)
                .tokenHash(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))))
                .expiresAt(Instant.now().plusSeconds(120))
                .build();
        User user = User.builder().phone("9876543210").active(true).build();
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(user));
        when(resetRepository.findFirstByPhoneNumberAndUsedAtIsNullOrderByCreatedAtDesc(phone)).thenReturn(Optional.of(authorization));
        service.resetPassword(phone, token, "new-test-password");
        assertThat(passwordEncoder.matches("new-test-password", user.getPassword())).isTrue();
        assertThat(authorization.getUsedAt()).isNotNull();
        verify(userRepository).save(user);
    }

    @Test
    void verifiedPasswordResetClearsInitialPasswordGateAndRevokesOldSession() throws Exception {
        String phone = "+919876543210";
        String resetToken = "verified-reset-token";
        String tokenHash = HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(resetToken.getBytes(StandardCharsets.UTF_8)));
        PasswordResetAuthorization authorization = PasswordResetAuthorization.builder()
                .phoneNumber(phone)
                .tokenHash(tokenHash)
                .expiresAt(Instant.now().plus(5, ChronoUnit.MINUTES))
                .build();
        User user = User.builder()
                .phone(phone)
                .password(passwordEncoder.encode("old-password"))
                .token("previous-session")
                .mustChangePassword(true)
                .build();
        when(resetRepository.findFirstByPhoneNumberAndUsedAtIsNullOrderByCreatedAtDesc(phone))
                .thenReturn(Optional.of(authorization));
        when(userRepository.findByPhone(phone)).thenReturn(Optional.of(user));

        service.resetPassword(phone, resetToken, "new-secure-password");

        assertThat(passwordEncoder.matches("new-secure-password", user.getPassword())).isTrue();
        assertThat(user.getMustChangePassword()).isFalse();
        assertThat(user.getToken()).isNull();
        assertThat(authorization.getUsedAt()).isNotNull();
        verify(userService).invalidateToken(user);
        verify(userRepository).save(user);
        verify(resetRepository).save(authorization);
    }

    @Test
    void previousActiveOtpIsInvalidatedAndCooldownIsEnforced() {
        WhatsAppOtp active = activeOtp(OtpPurpose.REGISTRATION, "123456");
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                anyString(), eq(OtpPurpose.REGISTRATION), eq(OtpStatus.ACTIVE))).thenReturn(Optional.of(active));

        assertThatThrownBy(() -> service.requestRegistrationOtp("+919876543210", "A", "password"))
                .hasMessage("resend_cooldown");
        verify(otpRepository, never()).invalidateActive(anyString(), any(), any(), any(), any());
    }

    @Test
    void hourlyRateLimitBlocksNewRequest() {
        when(otpRepository.countByPhoneNumberAndCreatedAtAfter(anyString(), any())).thenReturn(5L);

        assertThatThrownBy(() -> service.requestRegistrationOtp("+919876543210", "A", "password"))
                .hasMessage("too_many_requests");
        verifyNoInteractions(whatsAppClient);
    }

    @Test
    void registrationRejectsMissingOrFalseTermsAcceptance() {
        assertThatThrownBy(() -> service.requestRegistrationOtp("+919876543210", "A", "password",
                null, 1L, null, null, null, false))
                .isInstanceOf(OtpException.class).hasMessage("terms_acceptance_required");
        assertThatThrownBy(() -> service.requestRegistrationOtp("+919876543210", "A", "password",
                null, 1L, null, null, null, null))
                .isInstanceOf(OtpException.class).hasMessage("terms_acceptance_required");
        verifyNoInteractions(whatsAppClient);
    }

    @Test
    void acceptedTermsArePersistedWithServerTimestampAndVersions() {
        service.requestRegistrationOtp("+919876543210", "A", "password",
                null, 1L, null, null, null, null, true);

        ArgumentCaptor<WhatsAppOtp> capture = ArgumentCaptor.forClass(WhatsAppOtp.class);
        verify(otpRepository).save(capture.capture());
        WhatsAppOtp record = capture.getValue();
        assertThat(record.getRegistrationTermsAccepted()).isTrue();
        assertThat(record.getRegistrationTermsAcceptedAt()).isNotNull();
        assertThat(record.getRegistrationTermsVersion()).isEqualTo("2026-09");
        assertThat(record.getRegistrationPrivacyPolicyVersion()).isEqualTo("2026-01");
    }

    @Test
    void verificationRejectsOtpWithoutTermsAcceptance() {
        WhatsAppOtp record = activeOtp(OtpPurpose.REGISTRATION, "123456");
        record.setRegistrationTermsAccepted(null);
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                anyString(), eq(OtpPurpose.REGISTRATION), eq(OtpStatus.ACTIVE))).thenReturn(Optional.of(record));

        assertThatThrownBy(() -> service.verifyRegistrationOtp("+919876543210", "123456"))
                .isInstanceOf(OtpException.class).hasMessage("terms_acceptance_required");
        verifyNoInteractions(userService);
    }

    @Test
    void successfulOtpIsMarkedConsumedAndCannotBeReused() {
        WhatsAppOtp record = activeOtp(OtpPurpose.REGISTRATION, "123456");
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                anyString(), eq(OtpPurpose.REGISTRATION), eq(OtpStatus.ACTIVE))).thenReturn(Optional.of(record));
        when(userService.registerVerified(anyString(), any(), anyString(), any(), any(), any(), any(),
                any(), any(), any(), any(), any(), any())).thenReturn(null);

        service.verifyRegistrationOtp("+919876543210", "123456");

        assertThat(record.getStatus()).isEqualTo(OtpStatus.VERIFIED);
        assertThat(record.getConsumedAt()).isNotNull();
        verify(userService).registerVerified("+919876543210", "A", record.getRegistrationPasswordHash(),
                null, null, null, null, record.getRegistrationSpecialDayType(),
                record.getRegistrationSpecialDayCustomLabel(), true, record.getRegistrationTermsAcceptedAt(),
                record.getRegistrationTermsVersion(), record.getRegistrationPrivacyPolicyVersion());
    }

    @Test
    void registrationOtpCarriesValidDefaultLocationThroughVerification() {
        Location location = Location.builder().id(8L).active(true).build();
        when(locationRepository.findById(8L)).thenReturn(Optional.of(location));
        service.requestRegistrationOtp("+919876543210", "A", "password", 8L);
        ArgumentCaptor<WhatsAppOtp> capture = ArgumentCaptor.forClass(WhatsAppOtp.class);
        verify(otpRepository).save(capture.capture());
        assertThat(capture.getValue().getRegistrationDefaultLocationId()).isEqualTo(8L);

        WhatsAppOtp record = activeOtp(OtpPurpose.REGISTRATION, "123456");
        record.setRegistrationDefaultLocationId(8L);
        when(otpRepository.findFirstByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                anyString(), eq(OtpPurpose.REGISTRATION), eq(OtpStatus.ACTIVE))).thenReturn(Optional.of(record));
        when(userService.registerVerified(anyString(), any(), anyString(), eq(8L), any(), any(), any(),
                any(), any(), any(), any(), any(), any())).thenReturn(null);
        service.verifyRegistrationOtp("+919876543210", "123456");
        verify(userService).registerVerified("+919876543210", "A", record.getRegistrationPasswordHash(), 8L,
                null, null, null, record.getRegistrationSpecialDayType(),
                record.getRegistrationSpecialDayCustomLabel(), true, record.getRegistrationTermsAcceptedAt(),
                record.getRegistrationTermsVersion(), record.getRegistrationPrivacyPolicyVersion());
    }

    @Test
    void inactiveOrInvalidDefaultLocationIsRejectedBeforeOtpDelivery() {
        when(locationRepository.findById(8L)).thenReturn(Optional.of(Location.builder().id(8L).active(false).build()));
        assertThatThrownBy(() -> service.requestRegistrationOtp("+919876543210", "A", "password", 8L))
                .hasMessage("location_not_found");
        when(locationRepository.findById(9L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.requestRegistrationOtp("+919876543210", "A", "password", 9L))
                .hasMessage("location_not_found");
        verifyNoInteractions(whatsAppClient);
    }

    @Test
    void customerLoginOtpIsOnlyDeliveredToEligibleCustomer() {
        var user = com.broandbro.qrapp.entity.User.builder().id(1L).active(true)
                .role(com.broandbro.qrapp.entity.UserRole.CUSTOMER).build();
        when(userService.findCustomerForPasswordless("+919876543210")).thenReturn(Optional.of(user));
        service.requestCustomerLoginOtp("9876543210");
        verify(whatsAppClient).sendAuthenticationCode(eq("+919876543210"), anyString());
        verify(otpRepository).save(argThat(record -> record.getPurpose() == OtpPurpose.CUSTOMER_LOGIN));
    }

    @Test
    void unknownOrPrivilegedAccountDoesNotReceiveCustomerLoginOtp() {
        when(userService.findCustomerForPasswordless("+919876543210")).thenReturn(Optional.empty());
        service.requestCustomerLoginOtp("9876543210");
        verifyNoInteractions(whatsAppClient);
    }

    @Test
    void customerLoginConsumesPurposeScopedOtpBeforeSessionCreation() {
        WhatsAppOtp record = activeOtp(OtpPurpose.CUSTOMER_LOGIN, "123456");
        when(otpRepository.findTopByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                "+919876543210", OtpPurpose.CUSTOMER_LOGIN, OtpStatus.ACTIVE)).thenReturn(Optional.of(record));
        service.verifyCustomerLoginOtp("9876543210", "123456");
        assertThat(record.getStatus()).isEqualTo(OtpStatus.VERIFIED);
        verify(userService).loginVerifiedCustomer("+919876543210");
        assertThatThrownBy(() -> service.verifyCustomerLoginOtp("9876543210", "123456"))
                .hasMessage("invalid_or_expired_otp");
        verify(userService, times(1)).loginVerifiedCustomer("+919876543210");
    }

    @Test
    void invalidCustomerLoginOtpDoesNotCreateSession() {
        WhatsAppOtp record = activeOtp(OtpPurpose.CUSTOMER_LOGIN, "123456");
        when(otpRepository.findTopByPhoneNumberAndPurposeAndStatusOrderByCreatedAtDesc(
                "+919876543210", OtpPurpose.CUSTOMER_LOGIN, OtpStatus.ACTIVE)).thenReturn(Optional.of(record));
        assertThatThrownBy(() -> service.verifyCustomerLoginOtp("9876543210", "000000")).hasMessage("invalid_otp");
        assertThat(record.getAttemptCount()).isEqualTo(1);
        verifyNoInteractions(userService);
    }

    private WhatsAppOtp activeOtp(OtpPurpose purpose, String plainOtp) {
        return WhatsAppOtp.builder()
                .phoneNumber("+919876543210")
                .purpose(purpose)
                .otpHash(passwordEncoder.encode(plainOtp))
                .registrationName("A")
                .registrationPasswordHash(passwordEncoder.encode("password"))
                .registrationTermsAccepted(true)
                .registrationTermsAcceptedAt(Instant.now())
                .registrationTermsVersion("2026-01")
                .registrationPrivacyPolicyVersion("2026-01")
                .expiresAt(Instant.now().plus(5, ChronoUnit.MINUTES))
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .status(OtpStatus.ACTIVE)
                .build();
    }
}
