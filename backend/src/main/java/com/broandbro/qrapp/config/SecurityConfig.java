package com.broandbro.qrapp.config;

import com.broandbro.qrapp.security.TokenAuthFilter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    @Value("${app.admin.username:admin}")
    private String adminUsername;

    @Value("${app.admin.password:}")
    private String adminPassword;

    @Value("${app.cors.allowed-origins:http://localhost:5173}")
    private String allowedOrigins;

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public UserDetailsService users(PasswordEncoder passwordEncoder) {
        // An empty admin password must never create a known/default account.
        // Customer and application admins authenticate through the DB-backed flow.
        if (adminPassword == null || adminPassword.isBlank()) {
            return new InMemoryUserDetailsManager();
        }

        var admin = User.builder()
                .username(adminUsername)
                .password(passwordEncoder.encode(adminPassword))
                .roles("ADMIN")
                .build();

        return new InMemoryUserDetailsManager(admin);
    }

    @Bean
    public AuthenticationManager authenticationManager(
            AuthenticationConfiguration authenticationConfiguration
    ) throws Exception {

        return authenticationConfiguration.getAuthenticationManager();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        List<String> originList = CorsOrigins.resolve(allowedOrigins);
        configuration.setAllowedOrigins(originList);
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setExposedHeaders(List.of("Content-Disposition"));
        configuration.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public SecurityFilterChain filterChain(
            HttpSecurity http,
            TokenAuthFilter tokenAuthFilter,
            CorsConfigurationSource corsConfigurationSource
    ) throws Exception {

        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource))
                .csrf(AbstractHttpConfigurer::disable)

                .authorizeHttpRequests(auth -> auth

                        .requestMatchers(
                                HttpMethod.POST,
                                "/api/public/operator-onboarding/application",
                                "/api/public/operator-onboarding/submit",
                                "/api/public/operator-onboarding/open",
                                "/api/public/operator-onboarding/details",
                                "/api/public/operator-onboarding/suggest",
                                "/api/public/operator-onboarding/withdraw",
                                "/api/public/operator-onboarding/document",
                                "/api/public/operator-onboarding/code",
                                "/api/public/operator-onboarding/sign",
                                "/api/public/operator-onboarding/activation",
                                "/api/public/operator-onboarding/activate",
                                "/api/public/operator-onboarding/agreement-pdf",
                                "/api/public/partner-onboarding/open",
                                "/api/public/partner-onboarding/document",
                                "/api/public/partner-onboarding/accept",
                                "/api/public/partner-onboarding/code",
                                "/api/public/partner-onboarding/suggest",
                                "/api/public/partner-onboarding/withdraw",
                                "/api/public/operator-agreement/review",
                                "/api/public/operator-agreement/pdf",
                                "/api/public/operator-agreement/return",
                                "/auth/register",
                                "/auth/register/request-otp",
                                "/auth/register/verify-otp",
                                "/auth/login",
                                "/auth/login/request-otp",
                                "/auth/login/verify-otp",
                                "/auth/google/challenge",
                                "/auth/google/exchange",
                                "/auth/apple/challenge",
                                "/auth/apple/exchange",
                                "/auth/password/forgot/request-otp",
                                "/auth/password/forgot/verify-otp",
                                "/auth/password/reset",
                                "/auth/send-otp",
                                "/auth/verify-otp",
                                "/whatsapp/send",
                                "/whatsapp/verify-otp",
                                "/admin/login"
                        ).permitAll()

                        .requestMatchers(
                                "/terms-and-conditions",
                                "/privacy-policy",
                                "/refund-policy",
                                "/return-policy",
                                "/shipping-policy"
                        ).permitAll()

                        .requestMatchers("/uploads/**", "/api/public/location-images/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/public/partner-art/*/*", "/api/public/operator-art/*/*").permitAll()

                        // The published customer gallery is intentionally public. Uploads,
                        // customer-owned data, and moderation remain protected by their
                        // controller mappings below.
                        .requestMatchers(
                                HttpMethod.GET,
                                "/api/hall-of-happiness",
                                "/api/hall-of-happiness/config",
                                "/api/wall/posts", "/api/wall/posts/*", "/api/wall/party-menus"
                        ).permitAll()

                        // Minimal unauthenticated readiness probe for SSM deploys and Nginx.
                        // Do not expose other actuator endpoints or privileged APIs.
                        .requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/**").permitAll()

                        // Swagger / OpenAPI
                        .requestMatchers(
                                "/swagger-ui.html",
                                "/swagger-ui/**",
                                "/v3/api-docs",
                                "/v3/api-docs/**"
                        ).permitAll()

                        .requestMatchers("/webhook/**").permitAll()

                        .requestMatchers(HttpMethod.GET, "/webhooks/whatsapp").permitAll()
                        .requestMatchers(HttpMethod.POST, "/webhooks/whatsapp").permitAll()

                        .requestMatchers(
                                HttpMethod.GET,
                                "/menu",
                                "/menu/**",
                                "/categories/**",
                                "/api/mrp-product/products",
                                "/api/catalog/products",
                                "/api/combos",
                                "/api/combo-campaigns",
                                "/api/home/campaigns",
                                "/orders/pre-order/items", "/orders/pre-order/schedule"
                        ).permitAll()

                        .requestMatchers("/api/mrp-product/**")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER")

                        // BYOC cart evaluation — publicly accessible (no auth needed)
                        .requestMatchers(HttpMethod.POST, "/api/combo-campaigns/evaluate").permitAll()

                        // Public add-on options for a menu item (read-only)
                        .requestMatchers(HttpMethod.GET, "/api/menu/items/*/addons").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/menu/items/with-addons").permitAll()

                        // Recommendation: cart suggestions and interaction tracking are public
                        // (no customer login required). The analytics endpoint is protected at
                        // the controller level via @PreAuthorize.
                        .requestMatchers(HttpMethod.GET,  "/api/recommendations/cart").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/recommendations/cart").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/recommendations/interactions").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/cart/suggestions", "/orders/cart-check").permitAll()

                        .requestMatchers(
                                HttpMethod.POST,
                                "/menu"
                        ).hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER")

                        // Kitchen Queue — the only admin surface KITCHEN_STAFF may reach.
                        // These specific matchers must precede the generic /admin/** rule.
                        .requestMatchers(HttpMethod.GET, "/admin/orders/live", "/admin/pre-orders/kitchen")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER", "KITCHEN_STAFF")
                        .requestMatchers(HttpMethod.PATCH, "/admin/orders/*/status", "/admin/orders/*/items/*/ready")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER", "KITCHEN_STAFF")
                        .requestMatchers(HttpMethod.GET, "/admin/orders", "/admin/orders/*")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER", "KITCHEN_STAFF")

                        .requestMatchers("/admin/**")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER")

                        // Customer Company authorization is verified against the
                        // current database user by CustomerCompanyController.
                        .requestMatchers(
                                "/api/admin/customer-companies/**",
                                "/api/admin/locations/*/customer-companies/**"
                        ).authenticated()
                        .requestMatchers("/api/admin/hall-of-happiness/**")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER")

                        .requestMatchers("/api/admin/vendor-bills/**")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER")

                        .requestMatchers("/api/admin/**")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN")

                        .requestMatchers(HttpMethod.GET, "/api/locations/public").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/locations/public/search").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/locations/*/customer-companies").permitAll()
                        .requestMatchers("/api/locations/**").authenticated()

                        // All analytics endpoints — admin console roles. Must mirror
                        // the controller @PreAuthorize (ADMIN, SUPERUSER, SUPER_ADMIN,
                        // MANAGER); per-location scoping is enforced in the controllers
                        // via LocationAccessService so SUPER_ADMIN/MANAGER aren't blocked
                        // here at the URL layer.
                        .requestMatchers("/api/v1/analytics/**")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER")

                        // Food Court Management — admin console roles. Per-food-court
                        // scoping (and finer food-court roles) are enforced server-side in
                        // the controllers/services via FoodCourtAccessService, so MANAGER
                        // is not blocked here at the URL layer.
                        .requestMatchers("/api/v1/food-courts/**")
                        .hasAnyRole("ADMIN", "SUPERUSER", "SUPER_ADMIN", "MANAGER",
                                "FOODCOURT_SUPER_ADMIN", "FOODCOURT_ADMIN", "FOODCOURT_MANAGER",
                                "FOODCOURT_FINANCE", "FOODCOURT_OPERATIONS", "FOODCOURT_VIEWER")

                        .requestMatchers("/api/v1/partner/**")
                        .hasAnyRole("PARTNER_ADMIN", "PARTNER_USER")

                        .requestMatchers(HttpMethod.GET, "/api/operator/location-admin/settlements").hasRole("ADMIN")
                        .requestMatchers("/api/operator/**").hasAnyRole("OPERATOR_ADMIN", "OPERATOR_STAFF")
                        .requestMatchers("/api/vendor/**")
                        .hasRole("VENDOR")

                        // Allow wallet endpoints to pass through (controller will handle auth)
                        .requestMatchers("/api/wallet/**").permitAll()

                        // Party orders — user-facing (authentication enforced in controller)
                        .requestMatchers("/party-order/**").authenticated()

                        // Cache admin – no auth required
                        .requestMatchers("/api/cache/**").permitAll()

                        // Payment config — publicly readable (controls which methods are shown)
                        .requestMatchers(HttpMethod.GET, "/api/payment/**").permitAll()



                        .anyRequest()
                        .authenticated()
                )
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(new HttpStatusEntryPoint(org.springframework.http.HttpStatus.UNAUTHORIZED)))

                .addFilterBefore(
                        tokenAuthFilter,
                        BasicAuthenticationFilter.class
                )

                .httpBasic(AbstractHttpConfigurer::disable)

                .formLogin(AbstractHttpConfigurer::disable);

        return http.build();
    }
}
