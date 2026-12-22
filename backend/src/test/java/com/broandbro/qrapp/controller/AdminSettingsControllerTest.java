package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.AppSettingService;
import com.broandbro.qrapp.service.PaymentService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Runs the controller behind real method security, so the role rules themselves are tested. */
class AdminSettingsControllerTest {
    @Configuration
    @EnableMethodSecurity
    static class Security {
    }

    private static final Map<String, Boolean> ON = Map.of("enabled", true);
    private static final Map<String, Boolean> OFF = Map.of("enabled", false);

    private final AppSettingService settings = mock(AppSettingService.class);
    private final PaymentService payments = mock(PaymentService.class);
    private AnnotationConfigApplicationContext context;
    private AdminSettingsController controller;

    @BeforeEach
    void setUp() {
        context = new AnnotationConfigApplicationContext();
        context.register(Security.class);
        // Registered as finished objects: Spring would otherwise run PaymentService's private @PostConstruct on the mock.
        context.getBeanFactory().registerSingleton("settings", settings);
        context.getBeanFactory().registerSingleton("payments", payments);
        context.registerBean(AdminSettingsController.class);
        context.refresh();
        controller = context.getBean(AdminSettingsController.class);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
        context.close();
    }

    private void as(String... roles) {
        var token = new TestingAuthenticationToken("user", null, roles);
        token.setAuthenticated(true);
        SecurityContextHolder.getContext().setAuthentication(token);
    }

    @Test
    void superAdminControlsEveryMethodForTheChosenLocation() {
        as("ROLE_SUPER_ADMIN");
        when(payments.isPhonePeConfigured()).thenReturn(true);
        controller.togglePayment("wallet", 7L, OFF);
        controller.togglePayment("razorpay", 7L, ON);
        controller.togglePayment("phonepe", 7L, ON);
        controller.togglePayment("pay-at-stall", 7L, OFF);
        verify(settings).setWalletEnabled(7L, false);
        verify(settings).setRazorpayEnabled(7L, true);
        verify(settings).setPhonePeEnabled(7L, true);
        verify(settings).setPayAtStallEnabled(7L, false);
    }

    @Test
    void adminsCanSeeButNotChangePaymentMethods() {
        as("ROLE_ADMIN");
        assertThat(controller.getSettings(7L).getBody()).containsKeys("walletEnabled", "razorpayEnabled", "phonepeEnabled", "payAtStallEnabled");
        for (String method : new String[]{"wallet", "razorpay", "phonepe", "pay-at-stall"}) {
            assertThatThrownBy(() -> controller.togglePayment(method, 7L, ON)).isInstanceOf(AccessDeniedException.class);
        }
        as("ROLE_MANAGER");
        assertThatThrownBy(() -> controller.getSettings(7L)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void aLocationIsAlwaysRequired() {
        as("ROLE_SUPERUSER");
        assertThatThrownBy(() -> controller.togglePayment("pay-at-stall", null, ON))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("locationId_required");
        verifyNoInteractions(settings);
    }

    @Test
    void phonePeCannotBeSwitchedOnBeforeItsKeysExist() {
        as("ROLE_SUPER_ADMIN");
        assertThatThrownBy(() -> controller.togglePayment("phonepe", 7L, ON))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("phonepe_not_configured");
        verifyNoInteractions(settings);
        controller.togglePayment("phonepe", 7L, OFF);
        verify(settings).setPhonePeEnabled(7L, false);
    }
}
