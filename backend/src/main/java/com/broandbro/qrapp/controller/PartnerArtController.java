package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.storage.ImageStorageService;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * The pictures of the two companies' buildings in a partner's emails. The super admin's browser draws them from the
 * partner's logo; mail apps then load them from a public address nobody can guess.
 */
@RestController
@RequestMapping("/api")
public class PartnerArtController {
    static final String PUBLIC = "https://api.broandbro.in/api/public/partner-art/";
    private static final String SUPER_ADMIN = "hasRole('SUPER_ADMIN')", LOGOS = "locations/partner-logos/";
    private static final int MAX_PICTURE = 3_000_000;
    private static final Map<String, String> PICTURES = Map.of("invite", "invite", "soon", "soon", "open", "opened");

    private final JdbcTemplate db;
    private final ImageStorageService storage;

    public PartnerArtController(JdbcTemplate db, ImageStorageService storage) {
        this.db = db;
        this.storage = storage;
    }

    @PostMapping(value = "/v1/partners/{partnerId}/onboarding/art", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(SUPER_ADMIN)
    public Map<String, Object> save(@PathVariable long partnerId, @RequestParam String madeFrom, @RequestParam String colours, @RequestParam BigDecimal ratio,
                                    @RequestParam MultipartFile invite, @RequestParam MultipartFile soon, @RequestParam MultipartFile open) throws IOException {
        if (!Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM partner WHERE id = ?)", Boolean.class, partnerId)))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "partner_not_found");
        if (!colours.matches("#[0-9a-f]{6}(,#[0-9a-f]{6}){3}") || madeFrom.isBlank() || madeFrom.length() > 2000
                || ratio.compareTo(new BigDecimal("0.1")) < 0 || ratio.compareTo(BigDecimal.valueOf(20)) > 0) throw bad();
        db.update("INSERT INTO partner_art(token, partner_id, made_from, colours, ratio, invite, soon, opened) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                OperatorOnboardingController.issueToken(), partnerId, madeFrom, colours, ratio, gif(invite), gif(soon), gif(open));
        return latest(db, partnerId);
    }

    /** The partner's logo from our own address, so the browser may read its colours. */
    @GetMapping("/v1/partners/{partnerId}/onboarding/logo")
    @PreAuthorize(SUPER_ADMIN)
    public ResponseEntity<byte[]> logo(@PathVariable long partnerId) {
        var urls = db.queryForList("SELECT coalesce(logo_url, '') FROM partner WHERE id = ?", String.class, partnerId);
        int at = urls.isEmpty() ? -1 : urls.get(0).indexOf(LOGOS);
        String key = at < 0 ? "" : urls.get(0).substring(at);
        if (!key.matches(LOGOS + "[A-Za-z0-9._-]+")) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "logo_not_found");
        try {
            var file = storage.readImage(key);
            return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff").body(file.bytes());
        } catch (RuntimeException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "logo_not_found");
        }
    }

    @GetMapping("/public/partner-art/{token}/{name}.gif")
    public ResponseEntity<byte[]> picture(@PathVariable String token, @PathVariable String name) {
        String column = PICTURES.get(name);
        var rows = column == null ? List.<byte[]>of() : db.query("SELECT " + column + " FROM partner_art WHERE token = ?", (row, n) -> row.getBytes(1), token);
        if (rows.isEmpty()) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().contentType(MediaType.IMAGE_GIF).cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
                .header("X-Content-Type-Options", "nosniff").header("Cross-Origin-Resource-Policy", "cross-origin").body(rows.get(0));
    }

    /** What a partner sees while choosing their own password, before the portal opens. */
    @GetMapping("/v1/partner-welcome")
    @PreAuthorize("hasAnyRole('PARTNER_ADMIN', 'PARTNER_USER')")
    public Map<String, Object> welcome(Authentication auth) {
        var rows = db.queryForList("""
                SELECT p.id, p.display_name, p.logo_url FROM partner_user pu JOIN users u ON u.id = pu.user_id JOIN partner p ON p.id = pu.partner_id
                WHERE u.phone = ? AND pu.active ORDER BY pu.partner_id LIMIT 1
                """, auth.getName());
        if (rows.isEmpty()) return Map.of();
        var result = new LinkedHashMap<String, Object>();
        result.put("partnerName", rows.get(0).get("display_name"));
        result.put("logoUrl", rows.get(0).get("logo_url"));
        var art = latest(db, ((Number) rows.get(0).get("id")).longValue());
        if (art != null) result.put("art", Map.of("colours", art.get("colours"), "ratio", art.get("ratio")));
        return result;
    }

    /** The newest set for this partner, or null when none was drawn yet. */
    static Map<String, Object> latest(JdbcTemplate db, long partnerId) {
        var rows = db.queryForList("SELECT token, made_from, colours, ratio FROM partner_art WHERE partner_id = ? ORDER BY created_at DESC, token LIMIT 1", partnerId);
        if (rows.isEmpty()) return null;
        var result = new LinkedHashMap<String, Object>();
        result.put("madeFrom", rows.get(0).get("made_from"));
        result.put("colours", List.of(((String) rows.get(0).get("colours")).split(",")));
        result.put("ratio", rows.get(0).get("ratio"));
        result.put("pictures", PUBLIC + rows.get(0).get("token") + "/");
        return result;
    }

    private static byte[] gif(MultipartFile file) throws IOException {
        if (file.isEmpty() || file.getSize() > MAX_PICTURE) throw bad();
        byte[] bytes = file.getBytes();
        if (bytes.length < 14 || bytes[0] != 'G' || bytes[1] != 'I' || bytes[2] != 'F' || bytes[3] != '8') throw bad();
        return bytes;
    }

    private static ResponseStatusException bad() { return new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_picture"); }

    /** Without this the app-wide handler would turn every refusal into a server error. */
    @org.springframework.web.bind.annotation.ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> refused(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", String.valueOf(ex.getReason())));
    }
}
