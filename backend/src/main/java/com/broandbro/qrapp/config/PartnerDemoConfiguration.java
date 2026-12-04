package com.broandbro.qrapp.config;

import jakarta.persistence.EntityManager;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.security.SecurityProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Opt-in, read-only demonstration of existing partner endpoints.
 * Authentication always happens in the real schema before this servlet filter.
 * SET LOCAL is transaction-bound and cannot leak through the connection pool.
 * Never include public in the demo search path. Missing data fails closed.
 */
@Configuration
public class PartnerDemoConfiguration {
    private static final String PARTNER_CODE = "URBANWRK-E69AB3F33DDF4762B940";
    private static final String DATASET = "urbanwrk-hightech-v1";
    private static final String HEADER = "X-Partner-Demo";

    @Bean
    FilterRegistrationBean<OncePerRequestFilter> partnerDemoFilter(
            EntityManager em, PlatformTransactionManager transactionManager,
            @Value("${app.partner.demo.enabled:false}") boolean enabled) {
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.setReadOnly(true);
        tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        var filter = new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                            FilterChain chain) throws ServletException, IOException {
                String path = request.getServletPath();
                boolean availability = path.equals("/api/v1/partner/demo/availability");
                String mode = request.getHeader(HEADER);
                if (!availability && mode == null) {
                    chain.doFilter(request, response);
                    return;
                }
                if (!"GET".equals(request.getMethod())) {
                    reject(response, 403, "demo_read_only");
                    return;
                }
                if (!availability && (!"hightech".equals(mode) || !isAllowedPath(path))) {
                    reject(response, 403, "demo_endpoint_denied");
                    return;
                }
                if (!enabled) {
                    if (availability) write(response, 200, "{\"available\":false}");
                    else reject(response, 503, "demo_unavailable");
                    return;
                }
                Authentication auth = SecurityContextHolder.getContext().getAuthentication();
                if (auth == null || !auth.isAuthenticated() || auth.getAuthorities().stream().noneMatch(
                        a -> a.getAuthority().equals("ROLE_PARTNER_ADMIN") || a.getAuthority().equals("ROLE_PARTNER_USER"))) {
                    reject(response, 403, "demo_access_denied");
                    return;
                }
                try {
                    tx.executeWithoutResult(status -> {
                        // Explicitly verify real membership for EVERY request, not just the browser flag.
                        Number count = (Number) em.createNativeQuery("""
                            SELECT COUNT(*) FROM public.partner p
                            JOIN public.partner_user pu ON pu.partner_id=p.id
                            JOIN public.users u ON u.id=pu.user_id
                            WHERE p.partner_code=:code AND p.status='ACTIVE' AND pu.active=true
                            AND u.active=true AND u.phone=:phone AND u.role IN ('PARTNER_ADMIN','PARTNER_USER')
                            """).setParameter("code", PARTNER_CODE).setParameter("phone",auth.getName()).getSingleResult();
                        boolean ready = false;
                        if (count.longValue() == 1L) {
                            // Coordinate with owner enable/disable/removal; lock is released at transaction end.
                            em.createNativeQuery("SELECT CAST(pg_advisory_xact_lock_shared(90261204) AS text)").getSingleResult();
                        }
                        if (count.longValue() == 1L) {
                            Object relation = em.createNativeQuery("SELECT CAST(to_regclass('urbanwrk_demo.demo_metadata') AS text)").getSingleResult();
                            if (relation != null) {
                                Number seeded = (Number) em.createNativeQuery("""
                                    SELECT COUNT(*) FROM urbanwrk_demo.demo_metadata d
                                    JOIN urbanwrk_demo.users u ON u.phone=:phone
                                    JOIN urbanwrk_demo.partner_user pu ON pu.user_id=u.id AND pu.partner_id=d.partner_id
                                    WHERE d.dataset_key=:dataset AND d.partner_code=:code AND d.enabled=true AND pu.active=true AND u.active=true
                                    """).setParameter("phone",auth.getName()).setParameter("dataset",DATASET)
                                        .setParameter("code",PARTNER_CODE).getSingleResult();
                                ready = seeded.longValue() == 1L;
                            }
                        }
                        try {
                            if (availability) {
                                write(response,200,ready ? "{\"available\":true}" : "{\"available\":false}");
                                return;
                            }
                            if (!ready) {
                                reject(response,count.longValue()!=1L?403:503,"demo_unavailable_or_denied");
                                return;
                            }
                            em.createNativeQuery("SELECT set_config('search_path','urbanwrk_demo,pg_catalog',true)").getSingleResult();
                            // The same EntityManager transaction must be used by normal repositories.
                            Object schema = em.createNativeQuery("SELECT CAST(current_schema() AS text)").getSingleResult();
                            if (!"urbanwrk_demo".equals(schema)) {
                                throw new IllegalStateException("demo_schema_not_selected");
                            }
                            response.setHeader("Cache-Control","no-store");
                            response.setHeader("X-Partner-Dataset","synthetic-demo");
                            chain.doFilter(request,response);
                        } catch (IOException | ServletException e) {
                            throw new FilterFailure(e);
                        }
                    });
                } catch (FilterFailure e) {
                    if (e.getCause() instanceof IOException io) throw io;
                    throw (ServletException)e.getCause();
                } catch (RuntimeException e) {
                    // No retry against live data: a demo request must never silently become a live request.
                    if (response.isCommitted()) throw e;
                    reject(response,503,"demo_unavailable");
                }
            }
        };
        var registration = new FilterRegistrationBean<OncePerRequestFilter>(filter);
        registration.addUrlPatterns("/api/v1/partner/*");
        registration.setOrder(SecurityProperties.DEFAULT_FILTER_ORDER + 1);
        registration.setName("partnerDemoReadOnlyFilter");
        return registration;
    }

    static boolean isAllowedPath(String path) {
        return path.matches("/api/v1/partner/(me|dashboard|profile|users|locations(?:/[0-9]+(?:/(?:users|menu))?)?|orders(?:/[0-9]+)?|analytics/overview|insights/(?:overview|engagement|menu|feedback|locations)|finance/(?:agreements(?:/current)?|summary|preview|settlements(?:/[0-9]+(?:/(?:line-items|audit|statement\\.pdf))?)?)|reports(?:/[A-Za-z0-9_-]+/(?:summary|export\\.csv)|/executive\\.pdf)?|notifications(?:/unread-count)?)");
    }

    private static void reject(HttpServletResponse response,int status,String code) throws IOException {
        write(response,status,"{\"error\":\""+code+"\"}");
    }

    private static void write(HttpServletResponse response,int status,String body) throws IOException {
        response.setStatus(status);
        response.setHeader("Cache-Control","no-store");
        response.setContentType("application/json");
        response.getWriter().write(body);
    }
    private static final class FilterFailure extends RuntimeException {
        FilterFailure(Exception cause) { super(cause); }
    }
}
