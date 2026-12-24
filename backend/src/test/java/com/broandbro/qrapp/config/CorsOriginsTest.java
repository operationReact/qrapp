package com.broandbro.qrapp.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.DefaultCorsProcessor;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CorsOriginsTest {
    private static final String PROD = "https://broandbro.in,https://www.broandbro.in";

    private String allowedFor(String origin) throws Exception {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(CorsOrigins.resolve(PROD));
        config.setAllowedMethods(List.of("GET", "POST"));
        config.setAllowedHeaders(List.of("*"));
        config.setAllowCredentials(true);
        MockHttpServletRequest request = new MockHttpServletRequest("OPTIONS", "/api/locations/public");
        request.addHeader("Origin", origin);
        request.addHeader("Access-Control-Request-Method", "GET");
        request.addHeader("Access-Control-Request-Headers", "authorization");
        MockHttpServletResponse response = new MockHttpServletResponse();
        new DefaultCorsProcessor().processRequest(config, request, response);
        return response.getHeader("Access-Control-Allow-Origin");
    }

    @Test
    void acceptsTheWebsiteAndTheIphoneAppOnly() throws Exception {
        assertThat(allowedFor("https://broandbro.in")).isEqualTo("https://broandbro.in");
        assertThat(allowedFor("capacitor://localhost")).isEqualTo("capacitor://localhost");
        assertThat(allowedFor("https://evil.example")).isNull();
        assertThat(allowedFor("capacitor://evil.example")).isNull();
    }

    @Test
    void neverAllowsEveryOrigin() {
        assertThat(CorsOrigins.resolve("*")).doesNotContain("*").contains("https://broandbro.in", "capacitor://localhost");
        assertThat(CorsOrigins.resolve("")).containsExactly("http://localhost:5173", "capacitor://localhost");
    }
}
