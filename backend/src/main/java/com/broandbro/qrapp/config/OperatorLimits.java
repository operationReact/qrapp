package com.broandbro.qrapp.config;

import com.broandbro.qrapp.service.OperatorAccess;
import com.broandbro.qrapp.service.UserService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Operators cannot set a price by another route: combos, add-ons, offers and Bro &amp; Bro's own products are ours to change. What we buy them for is ours to read. */
@Configuration
public class OperatorLimits implements WebMvcConfigurer {
    private static final Set<String> READS = Set.of("GET", "HEAD", "OPTIONS");
    private final ObjectProvider<OperatorAccess> operators;
    private final ObjectProvider<UserService> users;

    public OperatorLimits(ObjectProvider<OperatorAccess> operators, ObjectProvider<UserService> users) { this.operators = operators; this.users = users; }

    @Override public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                boolean ourBooks = request.getRequestURI().startsWith(request.getContextPath() + "/api/mrp-product/engine") || request.getRequestURI().startsWith(request.getContextPath() + "/api/mrp-product/admin/products");
                if ((ourBooks || !READS.contains(request.getMethod())) && limited(request))
                    throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only Bro & Bro can change this at your food court.");
                return true;
            }
        }).addPathPatterns("/api/admin/addon-groups/**", "/api/admin/curated-combos/**", "/api/admin/combo-campaigns/**", "/api/admin/signature-products/**",
                "/api/admin/promotions/**", "/api/mrp-product/**", "/**/menu-items/set-price", "/**/vendor-costs/set");
    }

    private boolean limited(HttpServletRequest request) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        var access = operators.getIfAvailable();
        var people = users.getIfAvailable();
        if (auth == null || access == null || people == null) return false; // Signed-out requests are refused by the controllers.
        var user = people.findByPhone(auth.getName()).orElse(null);
        if (user == null) return false;
        String location = request.getParameter("locationId");
        return location != null && location.matches("\\d{1,18}") ? access.limited(user, Long.valueOf(location)) : access.limitedAnywhere(user);
    }
}
