package com.broandbro.qrapp.controller;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.nio.charset.StandardCharsets;
import java.io.IOException;
import org.springframework.core.io.ClassPathResource;

/** Owner-only lifecycle of the isolated UrbanWrk demo. No live business table is written. */
@RestController
@RequestMapping("/api/v1/partners/{partnerId}/hightech-demo")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class PartnerDemoAdminController {
    private static final String PARTNER_CODE = "URBANWRK-E69AB3F33DDF4762B940";
    private static final String DATASET = "urbanwrk-hightech-v1";
    private final JdbcTemplate jdbc;
    private final boolean featureEnabled;

    public PartnerDemoAdminController(JdbcTemplate jdbc,
            @Value("${app.partner.demo.enabled:false}") boolean featureEnabled) {
        this.jdbc = jdbc;
        this.featureEnabled = featureEnabled;
    }

    public record DemoStatus(boolean provisioned, boolean enabled, boolean featureEnabled, String locationName) {}
    public record ToggleRequest(Boolean enabled) {}

    @GetMapping
    @Transactional(readOnly = true)
    public DemoStatus status(@PathVariable Long partnerId) {
        verifyPartner(partnerId);
        jdbc.execute("SELECT pg_advisory_xact_lock_shared(90261204)");
        return readStatus(partnerId);
    }

    /** Explicit user-initiated generation of one fixed fixture; no SQL supplied by the client. */
    @PostMapping("/execute")
    @Transactional(timeout = 60)
    public DemoStatus execute(@PathVariable Long partnerId) {
        verifyPartner(partnerId);
        jdbc.execute("SELECT pg_advisory_xact_lock(90261204)");
        DemoStatus current = readStatus(partnerId);
        if (current.provisioned()) return current;
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM public.partner WHERE id=? AND partner_code=? AND status='ACTIVE')",
                Boolean.class, partnerId, PARTNER_CODE))) throw conflict("partner_inactive");
        if (Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='urbanwrk_demo')",Boolean.class)))
            throw conflict("demo_schema_identity_mismatch");
        String fixture;
        try (var in = new ClassPathResource("demo/urbanwrk-hightech-city.sql").getInputStream()) {
            fixture = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("Demo fixture unavailable",e);
        }
        jdbc.execute(fixture);
        DemoStatus generated = readStatus(partnerId);
        if (!generated.provisioned() || generated.enabled()) throw new IllegalStateException("Demo fixture validation failed");
        return generated;
    }

    @PatchMapping
    @Transactional
    public DemoStatus toggle(@PathVariable Long partnerId, @RequestBody ToggleRequest request) {
        verifyPartner(partnerId);
        jdbc.execute("SELECT pg_advisory_xact_lock(90261204)");
        DemoStatus current = readStatus(partnerId);
        if (!current.provisioned()) throw conflict("demo_not_provisioned");
        if (request == null || request.enabled() == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"enabled_required");
        if (request.enabled() && !featureEnabled) throw conflict("demo_feature_not_activated");
        if (request.enabled() && !Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM public.partner WHERE id=? AND partner_code=? AND status='ACTIVE')",
                Boolean.class, partnerId, PARTNER_CODE))) throw conflict("partner_inactive");
        int changed = jdbc.update("""
            UPDATE urbanwrk_demo.demo_metadata SET enabled=?,updated_at=now()
            WHERE dataset_key=? AND partner_id=? AND partner_code=? AND location_id=900001
            """,request.enabled(),DATASET,partnerId,PARTNER_CODE);
        if (changed != 1) throw conflict("demo_identity_mismatch");
        return readStatus(partnerId);
    }

    @DeleteMapping
    @Transactional
    public DemoStatus remove(@PathVariable Long partnerId, @RequestParam String confirmation) {
        verifyPartner(partnerId);
        if (!"Hi-Tech City".equals(confirmation)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"demo_confirmation_required");
        jdbc.execute("SELECT pg_advisory_xact_lock(90261204)");
        DemoStatus current = readStatus(partnerId);
        if (!current.provisioned()) return current;
        if (current.enabled()) throw conflict("disable_demo_before_delete");

        // All names are discovered from the exact isolated schema. Never CASCADE:
        // unexpected dependencies cause the entire transaction to roll back.
        List<String> tables = jdbc.queryForList("""
            SELECT table_name FROM information_schema.tables
            WHERE table_schema='urbanwrk_demo' AND table_type='BASE TABLE'
            ORDER BY table_name
            """,String.class);
        if (!tables.contains("demo_metadata") || !tables.contains("locations") || !tables.contains("orders"))
            throw conflict("demo_schema_identity_mismatch");
        for (String table : tables) {
            if (!table.matches("[a-z][a-z0-9_]*")) throw conflict("unexpected_demo_table");
            jdbc.execute("DROP TABLE urbanwrk_demo.\"" + table + "\" RESTRICT");
        }
        jdbc.execute("DROP SCHEMA urbanwrk_demo RESTRICT");
        return new DemoStatus(false,false,featureEnabled,"Hi-Tech City");
    }

    private void verifyPartner(Long id) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM public.partner WHERE id=? AND partner_code=?)",
                Boolean.class,id,PARTNER_CODE))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND,"demo_partner_not_found");
        }
    }

    private DemoStatus readStatus(Long partnerId) {
        String relation = jdbc.queryForObject(
                "SELECT CAST(to_regclass('urbanwrk_demo.demo_metadata') AS text)",String.class);
        if (relation == null) return new DemoStatus(false,false,featureEnabled,"Hi-Tech City");
        List<Boolean> flags = jdbc.queryForList("""
            SELECT enabled FROM urbanwrk_demo.demo_metadata
            WHERE dataset_key=? AND partner_id=? AND partner_code=? AND location_id=900001
            """,Boolean.class,DATASET,partnerId,PARTNER_CODE);
        if (flags.size()!=1) throw conflict("demo_identity_mismatch");
        return new DemoStatus(true,Boolean.TRUE.equals(flags.get(0)),featureEnabled,"Hi-Tech City");
    }

    private static ResponseStatusException conflict(String code) {
        return new ResponseStatusException(HttpStatus.CONFLICT,code);
    }
}
