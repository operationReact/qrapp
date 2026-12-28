package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.InvoiceConfigurationService;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/** The company's own papers, its directors and their signatures. Super admins only. */
@RestController
@RequestMapping("/api/admin/company-documents")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class CompanyDocumentsController {
    private static final Set<String> CATEGORIES = Set.of("IDENTITY", "REGISTRATION", "TAX", "LICENCE", "BANK", "AGREEMENT", "OTHER");
    private static final int MAX_FILE = 15 * 1024 * 1024, MAX_SIGNATURE = 5 * 1024 * 1024;
    private static final String WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final Logger log = LoggerFactory.getLogger(CompanyDocumentsController.class);

    private final JdbcTemplate db;
    private final InvoiceConfigurationService invoices;

    public CompanyDocumentsController(JdbcTemplate db, InvoiceConfigurationService invoices) {
        this.db = db;
        this.invoices = invoices;
    }

    public record Details(String title, String category, Long directorId, LocalDate expiresOn) {}
    public record Consent(boolean agreed) {}

    @GetMapping
    public ResponseEntity<Map<String, Object>> all() {
        var documents = db.queryForList("""
                SELECT id, category, title, director_id AS "directorId", expires_on::text AS "expiresOn", file_name AS "fileName",
                  content_type AS "contentType", size_bytes AS "size", created_at AS "addedAt" FROM company_document ORDER BY id DESC
                """);
        var directors = db.queryForList("SELECT id, name, title, signature, agreed_at AS \"agreedAt\", signs FROM company_director ORDER BY signs DESC, id");
        directors.forEach(row -> row.computeIfPresent("signature", (key, picture) -> PartnerAgreementSignatures.dataUrl((byte[]) picture)));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("documents", documents, "directors", directors));
    }

    // ---- Documents ---------------------------------------------------------------------------------------

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> add(@RequestParam MultipartFile file, @RequestParam String title, @RequestParam String category,
                                   @RequestParam(required = false) Long directorId, @RequestParam(required = false) String expiresOn, Authentication auth) {
        byte[] bytes = read(file, MAX_FILE);
        String name = fileName(file.getOriginalFilename()), type = typeOf(bytes, name);
        Long id = db.queryForObject("""
                INSERT INTO company_document(category, title, director_id, expires_on, file_name, content_type, size_bytes, file_bytes, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, category(category), words(title, 160), director(directorId), date(expiresOn), name, type, bytes.length, bytes, auth.getName());
        return Map.of("id", id);
    }

    @PutMapping("/{id}")
    public Map<String, Object> change(@PathVariable long id, @RequestBody Details request) {
        if (db.update("UPDATE company_document SET title = ?, category = ?, director_id = ?, expires_on = ? WHERE id = ?",
                words(request.title(), 160), category(request.category()), director(request.directorId()), request.expiresOn(), id) == 0) throw missing();
        return Map.of("id", id);
    }

    @GetMapping("/{id}/file")
    public ResponseEntity<byte[]> file(@PathVariable long id, Authentication auth) {
        var rows = db.queryForList("SELECT file_name, content_type, file_bytes FROM company_document WHERE id = ?", id);
        if (rows.isEmpty()) throw missing();
        log.info("Company document {} opened by {}", id, auth.getName());
        var row = rows.get(0);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff")
                .header("Content-Disposition", ContentDisposition.attachment().filename((String) row.get("file_name"), StandardCharsets.UTF_8).build().toString())
                .contentType(MediaType.parseMediaType((String) row.get("content_type"))).body((byte[]) row.get("file_bytes"));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> remove(@PathVariable long id, Authentication auth) {
        if (db.update("DELETE FROM company_document WHERE id = ?", id) == 0) throw missing();
        log.info("Company document {} deleted by {}", id, auth.getName());
        return ResponseEntity.noContent().build();
    }

    // ---- Directors ---------------------------------------------------------------------------------------

    @PostMapping(value = "/directors", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    public Map<String, Object> addDirector(@RequestParam String name, @RequestParam String title, @RequestParam(required = false) MultipartFile signature, Authentication auth) {
        Long id = db.queryForObject("INSERT INTO company_director(name, title, signature, created_by) VALUES (?, ?, ?, ?) RETURNING id", Long.class,
                words(name, 160), words(title, 120), signature(signature), auth.getName());
        return Map.of("id", id);
    }

    /** A new signature needs the director's agreement again before it is used. */
    @PutMapping(value = "/directors/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    public Map<String, Object> changeDirector(@PathVariable long id, @RequestParam String name, @RequestParam String title, @RequestParam(required = false) MultipartFile signature) {
        var before = lockDirector(id);
        boolean renamed = !words(name, 160).equals(before.get("name")) || !words(title, 120).equals(before.get("title"));
        if (Boolean.TRUE.equals(before.get("signs")) && (signature != null || renamed)) db.update("UPDATE company_director SET signs = false WHERE id = ?", id);
        byte[] picture = signature(signature);
        db.update("UPDATE company_director SET name = ?, title = ? WHERE id = ?", words(name, 160), words(title, 120), id);
        if (picture != null) db.update("UPDATE company_director SET signature = ?, agreed_at = NULL, agreed_by = NULL WHERE id = ?", picture, id);
        return Map.of("id", id);
    }

    @DeleteMapping("/directors/{id}")
    @Transactional
    public ResponseEntity<Void> removeDirector(@PathVariable long id) {
        if (Boolean.TRUE.equals(lockDirector(id).get("signs"))) throw conflict("director_signs");
        db.update("DELETE FROM company_director WHERE id = ?", id);
        return ResponseEntity.noContent().build();
    }

    /** From now on this director's name and signature go on invoices and on every partner agreement that is sent. */
    @PostMapping("/directors/{id}/sign")
    @Transactional
    public Map<String, Object> sign(@PathVariable long id, @RequestBody Consent request, Authentication auth) {
        if (!request.agreed()) throw bad("director_consent_required");
        db.queryForList("SELECT id FROM company_director ORDER BY id FOR UPDATE"); // Two admins choosing at once wait for each other.
        var director = lockDirector(id);
        byte[] picture = (byte[]) director.get("signature");
        if (picture == null) throw conflict("director_signature_missing");
        String name = (String) director.get("name"), title = (String) director.get("title");
        db.update("UPDATE company_director SET signs = false WHERE signs");
        db.update("UPDATE company_director SET signs = true, agreed_at = now(), agreed_by = ? WHERE id = ?", auth.getName(), id);
        // The wording stays the same; only who signs it changes. Links already sent keep the signature they were sent with.
        var terms = db.queryForList("SELECT body, signer_name, signer_title, signature FROM partner_terms ORDER BY id DESC LIMIT 1");
        if (!terms.isEmpty() && !(name.equals(terms.get(0).get("signer_name")) && title.equals(terms.get(0).get("signer_title"))
                && Arrays.equals(picture, (byte[]) terms.get(0).get("signature"))))
            db.update("INSERT INTO partner_terms(body, approved_by, signer_name, signer_title, signature) VALUES (?, ?, ?, ?, ?)", terms.get(0).get("body"), auth.getName(), name, title, picture);
        invoices.signWith(picture, name, title, auth.getName());
        var result = new LinkedHashMap<String, Object>();
        result.put("id", id);
        result.put("agreements", !terms.isEmpty());
        return result;
    }

    private Map<String, Object> lockDirector(long id) {
        var rows = db.queryForList("SELECT * FROM company_director WHERE id = ? FOR UPDATE", id);
        if (rows.isEmpty()) throw missing();
        return rows.get(0);
    }

    // ---- Checks ------------------------------------------------------------------------------------------

    private static byte[] read(MultipartFile file, int max) {
        if (file == null || file.isEmpty()) throw bad("file_required");
        if (file.getSize() > max) throw bad("file_too_large");
        try { return file.getBytes(); } catch (IOException ex) { throw bad("file_unreadable"); }
    }

    private static byte[] signature(MultipartFile file) {
        if (file == null) return null;
        try {
            byte[] picture = CompanySignature.tidy(read(file, MAX_SIGNATURE));
            if (picture != null) return picture;
        } catch (IOException | RuntimeException ex) {
            if (ex instanceof ResponseStatusException refused) throw refused;
        }
        throw bad("invalid_signature");
    }

    /** Goes by what is in the file, not by what the browser says it is. */
    static String typeOf(byte[] file, String name) {
        String start = new String(file, 0, Math.min(12, file.length), StandardCharsets.ISO_8859_1), lower = name.toLowerCase();
        if (start.startsWith("%PDF-")) return "application/pdf";
        if (start.startsWith("\u00ff\u00d8\u00ff")) return "image/jpeg";
        if (start.startsWith("\u0089PNG\r\n")) return "image/png";
        if (start.startsWith("RIFF") && start.endsWith("WEBP")) return "image/webp";
        if (start.startsWith("PK\u0003\u0004") && lower.endsWith(".docx")) return WORD;
        if (start.startsWith("PK\u0003\u0004") && lower.endsWith(".xlsx")) return EXCEL;
        throw bad("file_type");
    }

    private static String fileName(String name) {
        String clean = name == null ? "" : name.replaceAll(".*[/\\\\]", "").replaceAll("\\p{Cntrl}", "").strip();
        return clean.isEmpty() ? "document" : clean.length() > 160 ? clean.substring(clean.length() - 160) : clean;
    }

    private static String words(String value, int max) {
        String clean = value == null ? "" : value.strip().replaceAll("\\s+", " ");
        if (clean.isEmpty() || clean.length() > max) throw bad("details_required");
        return clean;
    }

    private static String category(String value) {
        if (value == null || !CATEGORIES.contains(value)) throw bad("details_required");
        return value;
    }

    private static LocalDate date(String value) {
        try { return value == null || value.isBlank() ? null : LocalDate.parse(value); } catch (java.time.DateTimeException ex) { throw bad("details_required"); }
    }

    private Long director(Long id) {
        if (id != null && db.queryForList("SELECT 1 FROM company_director WHERE id = ?", id).isEmpty()) throw bad("details_required");
        return id;
    }

    private static ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason); }
    private static ResponseStatusException conflict(String reason) { return new ResponseStatusException(HttpStatus.CONFLICT, reason); }
    private static ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "not_found"); }
}
