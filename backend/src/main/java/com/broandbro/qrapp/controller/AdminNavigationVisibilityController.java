package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.repository.AppSettingRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

/**
 * Which admin sidebar sections and pages are hidden, for every food court.
 * Navigation only: hiding never changes who may open a page or call its API.
 *
 * GET /admin/navigation-visibility  — any signed-in user (the sidebar reads it)
 * PUT /admin/navigation-visibility  — Super Admin only
 */
@RestController
@RequestMapping("/admin/navigation-visibility")
@RequiredArgsConstructor
public class AdminNavigationVisibilityController {
    static final String KEY = "admin_navigation_visibility";
    private static final int MAX_ITEMS = 100;
    private static final ObjectMapper JSON = new ObjectMapper();

    private final AppSettingRepository settings;

    /** hiddenSections: section names; hiddenPages: page paths such as /admin/gst-sales. */
    public record Visibility(List<String> hiddenSections, List<String> hiddenPages) {}

    @GetMapping
    @PreAuthorize("isAuthenticated()")
    public Visibility get() {
        return settings.findById(KEY).map(s -> read(s.getValue())).orElse(new Visibility(List.of(), List.of()));
    }

    @PutMapping
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public ResponseEntity<Visibility> update(@RequestBody Visibility body) {
        Visibility clean = validate(body);
        String value = write(clean);
        if (value.length() > 1024)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Too many hidden items to save. Show some items again and retry.");
        AppSetting setting = settings.findById(KEY).orElseGet(AppSetting::new);
        setting.setKey(KEY);
        setting.setDescription("Admin sidebar sections and pages hidden by a Super Admin");
        setting.setValue(value);
        settings.save(setting);
        return ResponseEntity.ok(clean);
    }

    static Visibility validate(Visibility body) {
        if (body == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Send hiddenSections and hiddenPages.");
        List<String> sections = clean(body.hiddenSections(), s -> s.length() <= 60 && s.matches("[\\p{L}0-9 &,'\\-]+"));
        List<String> pages = clean(body.hiddenPages(), p -> p.length() <= 120 && p.matches("/admin(/[a-z0-9-]+)*"));
        return new Visibility(sections, pages);
    }

    private static List<String> clean(List<String> values, java.util.function.Predicate<String> valid) {
        if (values == null) return List.of();
        if (values.size() > MAX_ITEMS) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Too many hidden items.");
        LinkedHashSet<String> out = new LinkedHashSet<>();
        for (String v : values) {
            String t = v == null ? "" : v.trim();
            if (t.isEmpty() || !valid.test(t)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid navigation item: " + t);
            out.add(t);
        }
        return List.copyOf(out);
    }

    // Stored compactly ("/admin/" dropped from page paths) to fit the 1,024-character setting.
    static String write(Visibility v) {
        try {
            return JSON.writeValueAsString(Map.of("s", v.hiddenSections(),
                    "p", v.hiddenPages().stream().map(p -> p.equals("/admin") ? "" : p.substring("/admin/".length())).toList()));
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    @SuppressWarnings("unchecked")
    static Visibility read(String value) {
        try {
            Map<String, List<String>> m = JSON.readValue(value, Map.class);
            List<String> s = m.getOrDefault("s", List.of());
            List<String> p = m.getOrDefault("p", List.<String>of()).stream().map(x -> x.isEmpty() ? "/admin" : "/admin/" + x).toList();
            return new Visibility(List.copyOf(s), p);
        } catch (Exception e) {
            return new Visibility(List.of(), List.of());
        }
    }
}
