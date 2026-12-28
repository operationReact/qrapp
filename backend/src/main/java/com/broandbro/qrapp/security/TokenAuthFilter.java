package com.broandbro.qrapp.security;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.repository.UserLocationAccessRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import com.broandbro.qrapp.entity.UserRole;

@Slf4j
@Component
@RequiredArgsConstructor
public class TokenAuthFilter extends OncePerRequestFilter {
    private final UserService userService;
    private final UserLocationAccessRepository accessRepository;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain) throws ServletException, IOException {
        String authHeader = request.getHeader("Authorization");
        log.debug("TokenAuthFilter processing request to: {} with auth header: {}", request.getRequestURI(), authHeader != null ? "present" : "missing");

        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7).trim();

            User u = userService.findByToken(token).orElse(null);
            if (u != null) {
                boolean customer = (u.getRole() == UserRole.CUSTOMER || u.getRole() == null)
                        && !Boolean.TRUE.equals(u.getIsAdmin()) && !Boolean.TRUE.equals(u.getIsSuperUser());
                boolean missingWorkplace = u.getDefaultLocation() == null || !Boolean.TRUE.equals(u.getDefaultLocation().getActive())
                        || u.getCustomerCompany() == null || !Boolean.TRUE.equals(u.getCustomerCompany().getActive());
                String path = request.getServletPath();
                boolean operator = u.getRole() == UserRole.OPERATOR_ADMIN || u.getRole() == UserRole.OPERATOR_STAFF;
                // Operators have a separate tenancy model and must never fall through to generic customer/admin endpoints.
                boolean operatorAuthRoute = path.equals("/auth/me") && ("GET".equals(request.getMethod()) || "PUT".equals(request.getMethod()));
                if (operator && !operatorAuthRoute && !path.equals("/auth/login") && !path.startsWith("/api/operator/")) {
                    response.sendError(403, "operator_portal_only"); return;
                }
                if (operator && Boolean.TRUE.equals(u.getMustChangePassword()) && path.startsWith("/api/operator/")) {
                    response.sendError(403, "password_change_required"); return;
                }
                // Someone who only has the password we emailed chooses their own before seeing anything.
                if (u.getFirstPasswordUntil() != null && path.startsWith("/api/v1/partner/")) {
                    response.sendError(403, "password_change_required"); return;
                }
                boolean setupRoute = (path.equals("/auth/me") && ("GET".equals(request.getMethod()) || "PUT".equals(request.getMethod())))
                        || ("GET".equals(request.getMethod()) && (path.equals("/api/locations/public") || path.equals("/api/locations/public/search")
                        || path.matches("/api/locations/[0-9]+/customer-companies")));
                if (customer && missingWorkplace && !setupRoute) {
                    response.setStatus(403);
                    response.setContentType("application/json");
                    response.getWriter().write("{\"error\":\"workplace_setup_required\"}");
                    return;
                }
                List<SimpleGrantedAuthority> authorities = new ArrayList<>();
                if (u.getIsAdmin()) {
                    authorities.add(new SimpleGrantedAuthority("ROLE_ADMIN"));
                }
                if (u.getIsSuperUser()) {
                    authorities.add(new SimpleGrantedAuthority("ROLE_SUPERUSER"));
                }
                UserRole role = u.getRole();
                String locationHeader = request.getHeader("X-Location-Id");
                if (!operator && !Boolean.TRUE.equals(u.getIsSuperUser())
                        && u.getRole() != UserRole.PARTNER_ADMIN
                        && u.getRole() != UserRole.PARTNER_USER
                        && locationHeader != null && locationHeader.matches("\\d+")) {
                    role = accessRepository.findByUserIdAndLocationId(u.getId(), Long.valueOf(locationHeader))
                            .filter(access -> Boolean.TRUE.equals(access.getActive())
                                    && access.getLocation() != null
                                    && Boolean.TRUE.equals(access.getLocation().getActive())
                                    && access.getRole() != null)
                            .map(com.broandbro.qrapp.entity.UserLocationAccess::getRole)
                            .orElse(UserRole.CUSTOMER);
                }
                authorities.add(new SimpleGrantedAuthority(
                        "ROLE_" + (role == null ? UserRole.CUSTOMER : role).name()));
                var auth = new UsernamePasswordAuthenticationToken(u.getPhone(), null, authorities);
                SecurityContextHolder.getContext().setAuthentication(auth);
                log.debug("Authentication established for request with {} authorities", authorities.size());
            } else {
                log.warn("Authentication rejected: bearer token did not match an active user");
            }
        } else {
            log.debug("No Bearer token found in Authorization header");
        }

        filterChain.doFilter(request, response);
    }
}
