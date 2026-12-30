package com.broandbro.qrapp.controller;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * The pictures of the Bro & Bro building and the operator's building in an operator's emails. The super admin's browser draws
 * them with the operator's name; mail apps then load them from a public address nobody can guess.
 */
@RestController
@RequestMapping("/api")
public class OperatorArtController {
    static final String PUBLIC = "https://api.broandbro.in/api/public/operator-art/";
    private static final String SUPER_ADMIN = "hasRole('SUPER_ADMIN')";
    private static final Map<String, String> PICTURES = Map.of("invite", "invite", "soon", "soon", "open", "opened");
    private final JdbcTemplate db;

    public OperatorArtController(JdbcTemplate db) { this.db = db; }

    /** What the newest set was drawn from, so it is only drawn again when something changed. */
    @GetMapping("/admin/operator-onboarding/{id}/art")
    @PreAuthorize(SUPER_ADMIN)
    public Map<String, Object> made(@PathVariable long id) {
        var rows = db.queryForList("SELECT made_from FROM operator_art WHERE onboarding_id = ? ORDER BY created_at DESC, token LIMIT 1", String.class, id);
        return Map.of("madeFrom", rows.isEmpty() ? "" : rows.get(0));
    }

    @PostMapping(value = "/admin/operator-onboarding/{id}/art", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(SUPER_ADMIN)
    public Map<String, Object> save(@PathVariable long id, @RequestParam String madeFrom, @RequestParam MultipartFile invite,
                                    @RequestParam MultipartFile soon, @RequestParam MultipartFile open) throws IOException {
        if (!Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_onboarding WHERE id = ?)", Boolean.class, id)))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "application_not_found");
        if (madeFrom.isBlank() || madeFrom.length() > 500) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_picture");
        db.update("INSERT INTO operator_art(token, onboarding_id, made_from, invite, soon, opened) VALUES (?, ?, ?, ?, ?, ?)",
                OperatorOnboardingController.issueToken(), id, madeFrom, PartnerArtController.gif(invite), PartnerArtController.gif(soon), PartnerArtController.gif(open));
        return Map.of("madeFrom", madeFrom);
    }

    @GetMapping("/public/operator-art/{token}/{name}.gif")
    public ResponseEntity<byte[]> picture(@PathVariable String token, @PathVariable String name) {
        String column = PICTURES.get(name);
        var rows = column == null ? List.<byte[]>of() : db.query("SELECT " + column + " FROM operator_art WHERE token = ?", (row, n) -> row.getBytes(1), token);
        if (rows.isEmpty()) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().contentType(MediaType.IMAGE_GIF).cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
                .header("X-Content-Type-Options", "nosniff").header("Cross-Origin-Resource-Policy", "cross-origin").body(rows.get(0));
    }

    /** Where this operator's pictures are, or null when none were drawn: the email then has the usual ones. */
    static String latest(JdbcTemplate db, long onboardingId) {
        var rows = db.queryForList("SELECT token FROM operator_art WHERE onboarding_id = ? ORDER BY created_at DESC, token LIMIT 1", String.class, onboardingId);
        return rows.isEmpty() ? null : PUBLIC + rows.get(0) + "/";
    }

    /** Without this the app-wide handler would turn every refusal into a server error. */
    @org.springframework.web.bind.annotation.ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> refused(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", String.valueOf(ex.getReason())));
    }
}
