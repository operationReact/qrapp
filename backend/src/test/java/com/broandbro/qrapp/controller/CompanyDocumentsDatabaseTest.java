package com.broandbro.qrapp.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.controller.CompanyDocumentsController.Consent;
import com.broandbro.qrapp.controller.CompanyDocumentsController.Details;
import com.broandbro.qrapp.service.InvoiceConfigurationService;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class CompanyDocumentsDatabaseTest {
    private JdbcTemplate root, db;
    private String schema;
    private CompanyDocumentsController papers;
    private Authentication admin;

    @BeforeEach
    void setup() throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        schema = "papers_test_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE SCHEMA " + schema);
        db = new JdbcTemplate(new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, "postgres", "queue_test"));
        db.execute("CREATE TABLE partner_terms(id BIGSERIAL PRIMARY KEY, body TEXT, approved_by TEXT, signer_name TEXT, signer_title TEXT, signature BYTEA)");
        try (var in = new ClassPathResource("db/migration/V216__company_documents.sql").getInputStream()) {
            db.execute(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        }
        papers = new CompanyDocumentsController(db, mock(InvoiceConfigurationService.class));
        admin = mock(Authentication.class);
        when(admin.getName()).thenReturn("owner");
    }

    @AfterEach
    void cleanup() { if (root != null && schema != null) root.execute("DROP SCHEMA " + schema + " CASCADE"); }

    private static String reason(org.junit.jupiter.api.function.Executable action) { return assertThrows(ResponseStatusException.class, action).getReason(); }
    private static MockMultipartFile file(String name, String start) { return new MockMultipartFile("file", name, "text/html", (start + "rest").getBytes(StandardCharsets.ISO_8859_1)); }
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> list(String key) { return (List<Map<String, Object>>) papers.all().getBody().get(key); }
    private static MockMultipartFile signature() throws Exception {
        var image = new java.awt.image.BufferedImage(300, 100, java.awt.image.BufferedImage.TYPE_INT_ARGB);
        var canvas = image.createGraphics();
        canvas.setColor(java.awt.Color.BLACK);
        canvas.fillRect(20, 40, 200, 4);
        canvas.dispose();
        var out = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image, "png", out);
        return new MockMultipartFile("signature", "s.png", "image/png", out.toByteArray());
    }

    @Test
    void keepsPapersPrivateAndInOrder() {
        assertEquals("hasRole('SUPER_ADMIN')", CompanyDocumentsController.class.getAnnotation(PreAuthorize.class).value());
        long id = (Long) papers.add(file("../a/Food licence.pdf", "%PDF-1.7 "), "  Food   licence ", "LICENCE", null, "2027-03-31", admin).get("id");
        var row = list("documents").get(0);
        assertEquals("Food licence", row.get("title"));
        assertEquals("Food licence.pdf", row.get("fileName"));
        assertEquals("application/pdf", row.get("contentType"));
        assertEquals("2027-03-31", row.get("expiresOn"));
        assertFalse(row.containsKey("file_bytes"));
        var opened = papers.file(id, admin);
        assertTrue(new String(opened.getBody(), StandardCharsets.ISO_8859_1).startsWith("%PDF-1.7"));
        assertTrue(opened.getHeaders().getCacheControl().contains("no-store"));
        papers.change(id, new Details("FSSAI licence", "LICENCE", null, LocalDate.of(2028, 3, 31)));
        assertEquals("2028-03-31", list("documents").get(0).get("expiresOn"));
        assertEquals("file_type", reason(() -> papers.add(file("page.pdf", "<html>"), "Page", "OTHER", null, null, admin)));
        assertEquals("details_required", reason(() -> papers.add(file("a.pdf", "%PDF-"), " ", "OTHER", null, null, admin)));
        assertEquals("details_required", reason(() -> papers.add(file("a.pdf", "%PDF-"), "A", "SECRET", null, null, admin)));
        assertEquals("details_required", reason(() -> papers.add(file("a.pdf", "%PDF-"), "A", "OTHER", 99L, null, admin)));
        papers.remove(id, admin);
        assertEquals("not_found", reason(() -> papers.file(id, admin)));
    }

    @Test
    void oneDirectorSignsAndOnlyAfterAgreeing() throws Exception {
        long first = (Long) papers.addDirector("First Director", "Director", signature(), admin).get("id"), second = (Long) papers.addDirector("Second Director", "Director", null, admin).get("id");
        long card = (Long) papers.add(file("card.jpg", "\u00ff\u00d8\u00ff"), "PAN card", "IDENTITY", second, "", admin).get("id");
        assertEquals("director_signature_missing", reason(() -> papers.sign(second, new Consent(true), admin)));
        assertEquals(false, papers.sign(first, new Consent(true), admin).get("agreements"), "No agreement wording is saved yet");
        assertEquals("director_signs", reason(() -> papers.removeDirector(first)));
        papers.changeDirector(second, "Second Director", "Director", signature());
        papers.sign(second, new Consent(true), admin);
        assertEquals(List.of(second, first), list("directors").stream().map(row -> row.get("id")).toList());
        assertEquals(1, db.queryForObject("SELECT count(*) FROM company_director WHERE signs", Integer.class));
        papers.changeDirector(second, "Second Director", "Director", signature());
        assertEquals(0, db.queryForObject("SELECT count(*) FROM company_director WHERE signs OR (id = " + second + " AND agreed_at IS NOT NULL)", Integer.class), "A new signature needs a new yes");
        papers.removeDirector(second);
        assertNull(db.queryForMap("SELECT director_id FROM company_document WHERE id = ?", card).get("director_id"), "Their papers stay");
    }
}
