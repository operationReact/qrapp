package com.broandbro.qrapp.controller;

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

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LetterheadControllerTest {
    @Configuration
    @EnableMethodSecurity
    static class Security {
    }

    private AnnotationConfigApplicationContext context;
    private LetterheadController controller;

    @BeforeEach
    void setUp() {
        context = new AnnotationConfigApplicationContext();
        context.register(Security.class);
        context.registerBean(LetterheadController.class);
        context.refresh();
        controller = context.getBean(LetterheadController.class);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
        context.close();
    }

    @Test
    void theSuperAdminGetsEachRealFile() throws Exception {
        as("SUPER_ADMIN");
        for (String[] file : new String[][]{{"pdf", "%PDF"}, {"word", "PK"}, {"preview", "PNG"}}) {
            byte[] bytes = controller.file(file[0]).getBody().getContentAsByteArray();
            assertThat(bytes.length).as(file[0]).isGreaterThan(10_000);
            assertThat(new String(bytes, 0, 8, StandardCharsets.ISO_8859_1)).as(file[0]).contains(file[1]);
        }
        assertThatThrownBy(() -> controller.file("../application.yml")).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void nobodyElseGetsIt() {
        for (String role : new String[]{"USER", "ADMIN", "MANAGER", "KITCHEN_STAFF"}) {
            as(role);
            assertThatThrownBy(() -> controller.file("pdf")).as(role).isInstanceOf(AccessDeniedException.class);
        }
    }

    private static void as(String role) {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("test", "n/a", "ROLE_" + role));
    }
}
