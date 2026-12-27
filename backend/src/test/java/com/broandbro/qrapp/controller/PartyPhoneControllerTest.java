package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.controller.PartyPhoneController.Phones;
import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.repository.AppSettingRepository;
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

import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Runs behind real method security, so the super admin rule itself is tested. */
class PartyPhoneControllerTest {
    @Configuration
    @EnableMethodSecurity
    static class Security {
    }

    private final Map<String, AppSetting> rows = new HashMap<>();
    private AnnotationConfigApplicationContext context;
    private PartyPhoneController controller;

    @BeforeEach
    void setUp() {
        AppSettingRepository settings = mock(AppSettingRepository.class);
        when(settings.findById(anyString())).thenAnswer(call -> Optional.ofNullable(rows.get(call.<String>getArgument(0))));
        when(settings.save(any(AppSetting.class))).thenAnswer(call -> {
            AppSetting row = call.getArgument(0);
            rows.put(row.getKey(), row);
            return row;
        });
        context = new AnnotationConfigApplicationContext();
        context.register(Security.class);
        context.getBeanFactory().registerSingleton("settings", settings);
        context.registerBean(PartyPhoneController.class);
        context.refresh();
        controller = context.getBean(PartyPhoneController.class);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
        context.close();
    }

    @Test
    void customersGetTheCompanyNumberUntilOneIsSaved() {
        as("USER");
        assertThat(controller.phones().phones()).containsExactly("9247583407");
    }

    @Test
    void theSuperAdminSavesOneOrTwoNumbersHoweverTheyAreTyped() {
        as("SUPER_ADMIN");
        assertThat(save("+91 90000 11111", "09000022222").phones()).containsExactly("9000011111", "9000022222");
        assertThat(controller.phones().phones()).containsExactly("9000011111", "9000022222");
        assertThat(save("9000011111", " ").phones()).containsExactly("9000011111");
        assertThat(save("9000011111", "90000-11111").phones()).containsExactly("9000011111");
        assertThat(controller.phones().phones()).containsExactly("9000011111");
    }

    @Test
    void wrongNumbersAreRefusedAndNothingChanges() {
        as("SUPER_ADMIN");
        save("9000011111");
        for (String[] wrong : new String[][]{{}, {"", null}, {"12345"}, {"9000011111", "abc"}, {"9000011111", "9000022222", "9000033333"}})
            assertThatThrownBy(() -> save(wrong)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> controller.save(new Phones(null))).isInstanceOf(ResponseStatusException.class);
        assertThat(controller.phones().phones()).containsExactly("9000011111");
    }

    @Test
    void nobodyElseCanChangeThem() {
        for (String role : new String[]{"USER", "ADMIN", "MANAGER", "KITCHEN_STAFF"}) {
            as(role);
            assertThatThrownBy(() -> save("9000011111")).as(role).isInstanceOf(AccessDeniedException.class);
        }
        assertThat(rows).isEmpty();
    }

    private Phones save(String... phones) {
        return controller.save(new Phones(Arrays.asList(phones)));
    }

    private static void as(String role) {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("test", "n/a", "ROLE_" + role));
    }
}
