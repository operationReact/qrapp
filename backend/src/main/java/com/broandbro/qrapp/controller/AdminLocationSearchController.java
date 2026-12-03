package com.broandbro.qrapp.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasAnyRole('SUPER_ADMIN','SUPERUSER')")
public class AdminLocationSearchController {
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final Cache<String, JsonNode> cache = Caffeine.newBuilder().maximumSize(500).expireAfterWrite(Duration.ofDays(7)).build();
    private final String endpoint;
    private long lastRequestNanos;
    private boolean requested;

    public AdminLocationSearchController(ObjectMapper mapper,
        @Value("${broandbro.geocoding.search-url:https://nominatim.openstreetmap.org/search}") String endpoint) {
        this.mapper = mapper;
        this.endpoint = endpoint;
    }

    // A single backend process serves the production admin application. Serialize upstream
    // calls and reject requests within one second, including from different administrators.
    @GetMapping("/location-search")
    public synchronized ResponseEntity<?> search(@RequestParam String q) {
        String query = q.trim().replaceAll("\\s+", " ");
        if (query.length() < 3 || query.length() > 200)
            return ResponseEntity.badRequest().body("Enter 3 to 200 characters.");
        String key = query.toLowerCase(Locale.ROOT);
        JsonNode cached = cache.getIfPresent(key);
        if (cached != null) return ResponseEntity.ok(cached);
        long now = System.nanoTime();
        if (requested && now - lastRequestNanos < 1_000_000_000L)
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).header("Retry-After", "1").body("Try again shortly.");
        lastRequestNanos = now;
        requested = true;
        try {
            URI uri = URI.create(endpoint + "?format=jsonv2&addressdetails=1&countrycodes=in&limit=5&q=" +
                URLEncoder.encode(query, StandardCharsets.UTF_8));
            HttpRequest request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10))
                .header("User-Agent", "BroAndBro-AdminLocationSearch/1.0 (https://broandbro.in)")
                .header("Accept", "application/json").header("Accept-Language", "en").GET().build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 429) return ResponseEntity.status(429).header("Retry-After", "60").body("Search rate limited.");
            if (response.statusCode() != 200) return ResponseEntity.status(503).body("Location search unavailable.");
            JsonNode body = mapper.readTree(response.body());
            if (!body.isArray()) return ResponseEntity.status(503).body("Location search unavailable.");
            cache.put(key, body);
            return ResponseEntity.ok(body);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return ResponseEntity.status(503).body("Location search interrupted.");
        } catch (Exception e) {
            return ResponseEntity.status(503).body("Location search unavailable.");
        }
    }
}
