package com.broandbro.qrapp.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.controller.PartnerOnboardingController.*;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.partnerfinance.enums.CommissionBasis;
import com.broandbro.qrapp.partnerfinance.service.PartnerAgreementService;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.exception.OtpException;
import com.broandbro.qrapp.service.OperatorEmailService;
import com.broandbro.qrapp.service.WhatsAppOtpService;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

@EnabledIfEnvironmentVariable(named = "MENU_IMAGE_BATCH_TEST_JDBC_URL", matches = ".+")
class PartnerOnboardingDatabaseTest {
    private JdbcTemplate root, db;
    private String schema;
    private UserRepository users;
    private OperatorEmailService email;
    private com.broandbro.qrapp.service.InvoiceConfigurationService invoices;
    private PartnerAgreementService commissions;
    private com.broandbro.qrapp.storage.ImageStorageService storage;
    private PartnerArtController art;
    private WhatsAppOtpService codes;
    private Authentication admin;
    private PartnerOnboardingController controller;

    @BeforeEach
    void setup() throws Exception {
        String url = System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", "queue_test"));
        schema = "partner_test_" + UUID.randomUUID().toString().replace("-", "");
        root.execute("CREATE SCHEMA " + schema);
        db = new JdbcTemplate(new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, "postgres", "queue_test"));
        db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY, name TEXT)");
        db.execute("CREATE TABLE users(id BIGINT PRIMARY KEY, phone TEXT, default_location_id BIGINT, active BOOLEAN)");
        db.execute("""
                CREATE TABLE partner(id BIGINT PRIMARY KEY, display_name TEXT, legal_name TEXT, status TEXT, primary_contact_name TEXT, primary_contact_email TEXT, logo_url TEXT,
                  primary_contact_phone TEXT, business_type TEXT, registered_address TEXT, city TEXT, state TEXT, pincode TEXT, gstin TEXT, gst_registered BOOLEAN,
                  pan TEXT, account_holder_name TEXT, bank_name TEXT, account_number TEXT, ifsc TEXT, updated_at TIMESTAMPTZ, updated_by TEXT, version BIGINT DEFAULT 0)
                """);
        db.execute("CREATE TABLE partner_location(id BIGINT PRIMARY KEY, partner_id BIGINT, location_id BIGINT, status TEXT)");
        db.execute("CREATE TABLE partner_user(partner_id BIGINT, user_id BIGINT, active BOOLEAN, created_at TIMESTAMPTZ, updated_at TIMESTAMPTZ, created_by TEXT, updated_by TEXT)");
        db.execute("CREATE TABLE partner_commission_agreement(partner_id BIGINT, rate_percent NUMERIC(7,4), commission_basis TEXT, status TEXT, effective_from DATE, effective_to DATE)");
        for (String migration : List.of("V198__partner_online_onboarding.sql", "V200__partner_agreement_signatures.sql", "V212__partner_onboarding_check_and_copies.sql", "V214__partner_pictures_and_first_login.sql", "V215__partner_agreement_suggestions.sql", "V216__company_documents.sql")) {
            try (var in = new ClassPathResource("db/migration/" + migration).getInputStream()) {
                db.execute(new String(in.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        db.execute("INSERT INTO locations VALUES (3, 'Mindspace')");
        db.execute("INSERT INTO partner(id, display_name, legal_name, status, primary_contact_name, primary_contact_email, primary_contact_phone) VALUES (7, 'Fixture Spaces', 'Fixture Spaces', 'ACTIVE', 'Asha', 'asha@example.invalid', '98765 43210')");
        users = mock(UserRepository.class);
        email = mock(OperatorEmailService.class);
        commissions = mock(PartnerAgreementService.class);
        codes = mock(WhatsAppOtpService.class);
        doThrow(new OtpException("invalid_otp")).when(codes).verifyPartnerSigningOtp(anyString(), eq("000000"));
        admin = mock(Authentication.class);
        when(admin.getName()).thenReturn("+919000000001");
        when(users.findByPhone(anyString())).thenReturn(Optional.empty());
        when(users.findByPhone("+919000000001")).thenReturn(Optional.of(User.builder().id(1L).phone("+919000000001").name("Owner").build()));
        when(users.saveAndFlush(any(User.class))).thenAnswer(call -> {
            User user = call.getArgument(0);
            assertEquals(UserRole.PARTNER_ADMIN, user.getRole());
            assertFalse(user.getIsAdmin());
            assertFalse(user.getIsSuperUser());
            user.setId(50L);
            db.update("INSERT INTO users(id, phone, active, first_password_until) VALUES (50, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET first_password_until = excluded.first_password_until",
                    user.getPhone(), user.getActive(), user.getFirstPasswordUntil() == null ? null : java.sql.Timestamp.from(user.getFirstPasswordUntil()));
            when(users.findById(50L)).thenReturn(Optional.of(user));
            return user;
        });
        PasswordEncoder encoder = mock(PasswordEncoder.class);
        when(encoder.encode(anyString())).thenReturn("encoded");
        invoices = mock(com.broandbro.qrapp.service.InvoiceConfigurationService.class);
        controller = new PartnerOnboardingController(db, users, encoder, email, commissions, codes, new CompanySignature(db, invoices));
        when(invoices.readAsset("signature")).thenReturn(Optional.empty());
        storage = mock(com.broandbro.qrapp.storage.ImageStorageService.class);
        art = new PartnerArtController(db, storage);
    }

    @AfterEach
    void cleanup() { if (root != null && schema != null) root.execute("DROP SCHEMA " + schema + " CASCADE"); }

    private static String reason(org.junit.jupiter.api.function.Executable action) { return assertThrows(ResponseStatusException.class, action).getReason(); }
    private void ready() {
        db.execute("INSERT INTO partner_location VALUES (1, 7, 3, 'ACTIVE')");
        controller.approveTerms(new Terms("1. Fixture clause", true, "Fixture Owner", "Designated Partner", picture(true), false), admin);
    }
    private String invite(String rate) {
        db.update("UPDATE partner_onboarding SET created_at = now() - interval '1 hour'");
        String link = (String) controller.invite(7, new Invite(rate == null ? null : new BigDecimal(rate), CommissionBasis.NET_SALES, COPIES, true, false), admin).getBody().get("link");
        return link.substring(link.indexOf("#token=") + 7);
    }
    private Acceptance form(String token, String hash, boolean accepted, String confirmAccount) {
        return form(token, hash, accepted, confirmAccount, "123456", "aabcu9603r", picture(true));
    }
    private Acceptance form(String token, String hash, boolean accepted, String confirmAccount, String code, String pan, String cheque) {
        return new Acceptance(token, hash, accepted, "Asha Rao", "Director", picture(true), "Fixture Spaces Private Limited", "Private limited", "Plot 1", "Hyderabad", "Telangana", "500081",
                "36aabcu9603r1zx", pan, "Fixture Spaces", "Fixture Bank", "000000123456", confirmAccount, "test0123456", cheque, code);
    }
    /** A small drawn line, or an empty picture. */
    private static String picture(boolean drawn) {
        try {
            var image = new java.awt.image.BufferedImage(300, 100, java.awt.image.BufferedImage.TYPE_INT_ARGB);
            var canvas = image.createGraphics();
            canvas.setColor(java.awt.Color.BLACK);
            if (drawn) canvas.fillRect(20, 40, 200, 4);
            canvas.dispose();
            var out = new java.io.ByteArrayOutputStream();
            javax.imageio.ImageIO.write(image, "png", out);
            return "data:image/png;base64," + java.util.Base64.getEncoder().encodeToString(out.toByteArray());
        } catch (java.io.IOException ex) { throw new IllegalStateException(ex); }
    }
    private static final List<String> COPIES = List.of(" Accounts@example.invalid", "legal@example.invalid", "accounts@example.invalid", "ASHA@example.invalid", "");
    private String offer(String token) { return (String) controller.open(new Token(token)).getBody().get("offerHash"); }

    /** Partner agreements carry the director's signature from the invoices. */
    @Test
    void usesTheSignatureFromTheInvoices() throws Exception {
        db.execute("INSERT INTO partner_location VALUES (1, 7, 3, 'ACTIVE')");
        var usual = (java.util.Map<?, ?>) controller.terms().get("company");
        assertEquals("VANGAPANDU PEDDIRAJU", usual.get("name"));
        assertNull(usual.get("signature"));
        assertEquals("company_signature_missing", reason(() -> controller.approveTerms(new Terms("1. Fixture clause", true, null, "Director", null, true), admin)));
        // A big photo of blue ink on greyish paper, as it might be saved for invoices.
        var photo = new java.awt.image.BufferedImage(2400, 1600, java.awt.image.BufferedImage.TYPE_INT_RGB);
        var canvas = photo.createGraphics();
        canvas.setColor(new java.awt.Color(232, 230, 226));
        canvas.fillRect(0, 0, 2400, 1600);
        canvas.setColor(new java.awt.Color(30, 50, 190));
        canvas.fillRect(400, 700, 1600, 40);
        canvas.fillRect(1100, 500, 40, 400);
        canvas.dispose();
        var file = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(photo, "jpg", file);
        when(invoices.readAsset("signature")).thenReturn(Optional.of(new com.broandbro.qrapp.storage.ImageStorageService.StoredContent(file.toByteArray(), "image/jpeg")));
        var saved = controller.approveTerms(new Terms("1. Fixture clause", true, "Someone Else", "Director", null, true), admin);
        assertEquals("VANGAPANDU PEDDIRAJU", saved.get("signerName"), "The name always belongs to the signature");
        assertEquals("Director", saved.get("signerTitle"));
        assertEquals(((java.util.Map<?, ?>) saved.get("company")).get("signature"), saved.get("signature"));
        var picture = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(db.queryForObject("SELECT signature FROM partner_terms ORDER BY id DESC LIMIT 1", byte[].class)));
        assertTrue(picture.getWidth() <= 900 && picture.getHeight() <= 300 && picture.getWidth() > 600, "Cut to the signature and made smaller");
        assertEquals(0xFFFFFF, picture.getRGB(2, 2) & 0xFFFFFF, "On white paper");
        assertNotNull(invite("10"));

        // Choosing a director in Company documents changes who signs, with the same wording.
        var papers = new CompanyDocumentsController(db, invoices);
        long id = (Long) papers.addDirector("Second Director", "Director", new org.springframework.mock.web.MockMultipartFile("signature", "s.jpg", "image/jpeg", file.toByteArray()), admin).get("id");
        assertEquals("director_consent_required", reason(() -> papers.sign(id, new CompanyDocumentsController.Consent(false), admin)));
        assertEquals(true, papers.sign(id, new CompanyDocumentsController.Consent(true), admin).get("agreements"));
        var now = controller.terms();
        assertEquals("Second Director", now.get("signerName"));
        assertEquals("1. Fixture clause", now.get("body"));
        assertEquals(((java.util.Map<?, ?>) now.get("company")).get("signature"), now.get("signature"));
        verify(invoices).signWith(any(byte[].class), eq("Second Director"), eq("Director"), eq("+919000000001"));
    }

    @Test
    void invitationNeedsLocationAndApprovedTerms() {
        assertEquals("partner_location_required", reason(() -> invite("10")));
        db.execute("INSERT INTO partner_location VALUES (1, 7, 3, 'ACTIVE')");
        assertEquals("partner_terms_required", reason(() -> invite("10")));
        assertEquals("signature_required", reason(() -> controller.approveTerms(new Terms("x", true, "Owner", "Partner", picture(false), false), admin)));
        assertEquals("invalid_signature", reason(() -> controller.approveTerms(new Terms("x", true, "Owner", "Partner", "data:image/png;base64,AAAA", false), admin)));
        db.execute("INSERT INTO partner_terms(body, approved_by) VALUES ('Approved before signatures', 'owner')");
        assertEquals("partner_terms_signature_required", reason(() -> invite("10")));
        assertEquals("terms_confirmation_required", reason(() -> controller.approveTerms(new Terms("x", false, null, null, null, false), admin)));
        verifyNoInteractions(email);
    }

    @Test
    void partnerReadsAcceptsAndGetsALogin() throws Exception {
        ready();
        String token = invite("10");
        verify(email).sendPartnerInvitation(argThat(mail -> mail.recipient().equals("asha@example.invalid") && mail.cc().equals(List.of("accounts@example.invalid", "legal@example.invalid")) && mail.link().endsWith(token)));
        assertNotEquals(token, db.queryForObject("SELECT token_hash FROM partner_onboarding", String.class));
        var opened = controller.open(new Token(token)).getBody();
        assertEquals("1. Fixture clause", opened.get("terms"));
        assertEquals(true, opened.get("bankRequired"));
        assertTrue(opened.get("companySigner").toString().contains("Fixture Owner"));
        try (var pdf = Loader.loadPDF(controller.document(new Token(token)).getBody())) {
            String text = new PDFTextStripper().getText(pdf);
            assertTrue(text.contains("Fixture Owner"), text);
            assertTrue(text.contains("Not signed yet"), text);
        }
        String hash = (String) opened.get("offerHash");
        var http = new MockHttpServletRequest();
        http.addHeader("X-Forwarded-For", "6.6.6.6, 203.0.113.9");

        assertEquals("acceptance_required", reason(() -> controller.accept(form(token, hash, false, "000000123456"), http)));
        assertEquals("terms_changed_reload", reason(() -> controller.accept(form(token, "other", true, "000000123456"), http)));
        assertEquals("account_numbers_do_not_match", reason(() -> controller.accept(form(token, hash, true, "1"), http)));
        verify(codes, never()).verifyPartnerSigningOtp(anyString(), anyString());
        controller.code(new Token(token));
        verify(codes).requestPartnerSigningOtp("+919876543210");
        var wrong = form(token, hash, true, "000000123456", "000000", "AABCU9603R", picture(true));
        assertEquals("invalid_otp", assertThrows(OtpException.class, () -> controller.accept(wrong, http)).getMessage());
        assertEquals("pan_required", reason(() -> controller.accept(form(token, hash, true, "000000123456", "123456", null, picture(true)), http)));
        assertEquals("cheque_required", reason(() -> controller.accept(form(token, hash, true, "000000123456", "123456", "AABCU9603R", null), http)));
        assertEquals("invalid_cheque", reason(() -> controller.accept(form(token, hash, true, "000000123456", "123456", "AABCU9603R", "data:image/png;base64,AAAA"), http)));
        verify(users, never()).saveAndFlush(any());
        verifyNoInteractions(commissions);

        controller.accept(form(token, hash, true, "000000123456"), http);
        verify(commissions).createAccepted(eq(7L), argThat(rate -> rate.compareTo(BigDecimal.TEN) == 0), eq(CommissionBasis.NET_SALES), any(User.class), anyString());
        verify(users, never()).saveAndFlush(any());
        assertEquals(0, db.queryForObject("SELECT count(*) FROM partner_user", Integer.class), "signing makes no login");
        assertEquals("Fixture Spaces Private Limited", db.queryForObject("SELECT legal_name FROM partner", String.class));
        assertEquals("36AABCU9603R1ZX", db.queryForObject("SELECT gstin FROM partner", String.class));
        assertEquals("already_accepted", reason(() -> controller.accept(form(token, hash, true, "000000123456"), http)));
        assertEquals(true, controller.open(new Token(token)).getBody().get("completed"));
        assertFalse(controller.open(new Token(token)).getBody().containsKey("details"));
        assertEquals("partner_already_onboarded", reason(() -> invite("10")));

        byte[] file = controller.agreement(7).getBody();
        verify(email).sendSignedAgreement(argThat(mail -> mail.recipient().equals("asha@example.invalid") && java.util.Arrays.equals(file, mail.pdf())));
        assertArrayEquals(file, controller.document(new Token(token)).getBody());
        try (var pdf = Loader.loadPDF(file)) {
            String text = new PDFTextStripper().getText(pdf).replaceAll("\\s+", " ");
            assertTrue(text.contains("10% of the amount customers paid"), text);
            assertTrue(text.contains("Asha Rao"), text);
            assertTrue(text.contains("Fixture Owner"), text);
            assertTrue(text.contains("Director"), text);
            int pictures = 0;
            for (var page : pdf.getPages()) for (var name : page.getResources().getXObjectNames()) if (page.getResources().isImageXObject(name)) pictures++;
            assertEquals(3, pictures, "our logo and both signatures");
            assertFalse(text.contains("BB-PRT") || text.contains("version"), text);
            assertTrue(text.contains("203.0.113.9"), text);
            assertTrue(text.contains("ending 3456"), text);
            assertTrue(text.contains("code sent on WhatsApp to the number ending 3210"), text);
            assertFalse(text.contains("000000123456"), text);
        }
    }

    @Test
    void aNewLinkReplacesTheOldOneAndFailedEmailStillGivesALink() {
        ready();
        String first = invite("10");
        when(email.sendPartnerInvitation(any())).thenThrow(new OperatorEmailService.ProviderRejected());
        String second = invite(null);
        assertEquals("invitation_invalid_or_expired", reason(() -> controller.open(new Token(first))));
        assertNotNull(offer(second));
        assertEquals("FAILED", db.queryForObject("SELECT email_state FROM partner_onboarding WHERE status = 'INVITED'", String.class));
        assertEquals("invitation_just_sent", reason(() -> controller.invite(7, new Invite(null, null, null, false, false), admin)));
        controller.cancel(7);
        assertEquals("invitation_invalid_or_expired", reason(() -> controller.open(new Token(second))));
        String third = invite(null);
        db.update("UPDATE partner_onboarding SET expires_at = now() - interval '1 minute' WHERE status = 'INVITED'");
        assertEquals("invitation_invalid_or_expired", reason(() -> controller.open(new Token(third))));
    }

    @Test
    void anotherPersonsNumberIsRefusedAndAnExistingLoginIsKept() {
        ready();
        when(users.findByPhone("+919876543210")).thenReturn(Optional.of(User.builder().id(60L).phone("+919876543210").build()));
        assertEquals("phone_taken", reason(() -> invite("10")));
        db.execute("INSERT INTO partner_user(partner_id, user_id, active) VALUES (7, 60, true)");
        db.execute("INSERT INTO partner_commission_agreement VALUES (7, 12.5, 'GROSS_SALES', 'ACTIVE', current_date - 30, NULL)");
        String token = invite("99");
        var opened = controller.open(new Token(token)).getBody();
        assertEquals(0, new BigDecimal("12.5").compareTo((BigDecimal) opened.get("ratePercent")));
        controller.accept(form(token, (String) opened.get("offerHash"), true, "000000123456"), new MockHttpServletRequest());
        verify(users, never()).saveAndFlush(any());
        verifyNoInteractions(commissions);
    }

    @Test
    void theLoginIsMadeAndEmailedOnlyWhenTheFoodCourtOpens() {
        ready();
        String token = invite("10");
        controller.accept(form(token, offer(token), true, "000000123456"), new MockHttpServletRequest());
        assertEquals(0, db.queryForObject("SELECT count(*) FROM users WHERE id = 50", Integer.class));
        assertEquals(false, controller.open(new Token(token)).getBody().get("approved"));
        assertNotNull(controller.cheque(7).getBody());
        controller.check(7, new Checks(List.of("company", "signer", "pan", "made-up")));
        assertEquals("partner_checks_left", reason(() -> controller.approve(7, admin)));
        assertEquals("nothing_to_send", reason(() -> controller.loginAgain(7)));
        controller.check(7, new Checks(List.of("company", "signer", "pan", "bank")));
        assertEquals(1, controller.overview().size());
        verify(email, never()).sendLogin(any());

        when(email.sendLogin(any())).thenThrow(new OperatorEmailService.ProviderRejected()).thenReturn("id");
        var opened = (java.util.Map<?, ?>) controller.approve(7, admin).getBody().get("invitation");
        assertEquals("FAILED", opened.get("loginEmailState"));
        assertEquals(true, opened.get("loginWaiting"));
        assertEquals(true, db.queryForObject("SELECT active AND first_password_until > now() + interval '6 days' FROM users WHERE id = 50", Boolean.class));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM partner_user WHERE partner_id = 7 AND user_id = 50 AND active", Integer.class));
        assertEquals(3L, db.queryForObject("SELECT default_location_id FROM users WHERE id = 50", Long.class));
        assertEquals("nothing_to_check", reason(() -> controller.approve(7, admin)));
        assertEquals("invitation_just_sent", reason(() -> controller.loginAgain(7)));
        db.update("UPDATE partner_onboarding SET login_sent_at = now() - interval '1 minute'");
        controller.loginAgain(7);
        var sent = org.mockito.ArgumentCaptor.forClass(OperatorEmailService.LoginMail.class);
        verify(email, times(2)).sendLogin(sent.capture());
        var mails = sent.getAllValues();
        assertTrue(mails.get(0).password().matches("[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){2}"), "a first password that can be read out");
        assertNotEquals(mails.get(0).password(), mails.get(1).password());
        assertEquals("Fixture Owner", mails.get(1).look().signer());
        assertEquals(List.of("Mindspace"), mails.get(1).locations());

        users.findById(50L).get().setPassword("their own");
        db.update("UPDATE users SET first_password_until = NULL WHERE id = 50");
        db.update("UPDATE partner_onboarding SET login_sent_at = now() - interval '1 minute'");
        assertEquals("login_already_used", reason(() -> controller.loginAgain(7)), "never replaces a password they chose");
        assertEquals("partner_already_onboarded", reason(() -> invite("10")));
        db.update("UPDATE partner_onboarding SET created_at = now() - interval '1 hour'");
        assertNotNull(controller.invite(7, new Invite(null, null, null, false, true), admin).getBody().get("link"));
        assertNotNull(controller.agreement(7).getBody(), "the first agreement stays while the new one is unsigned");
    }

    @Test
    void aPartnerWhoAlreadySignsInGetsNoNewPassword() {
        ready();
        String token = invite(null);
        controller.accept(form(token, offer(token), true, "000000123456"), new MockHttpServletRequest());
        db.execute("INSERT INTO users(id, phone, active) VALUES (61, '+919876543210', false)");
        db.update("UPDATE partner_onboarding SET login_user_id = 61, checks = E'company\\nsigner'"); // Signed before logins moved to opening day.
        controller.approve(7, admin);
        assertEquals(true, db.queryForObject("SELECT active FROM users WHERE id = 61", Boolean.class));
        verify(users, never()).saveAndFlush(any());
        verify(email).sendLogin(argThat(mail -> mail.password() == null));
    }

    @Test
    void picturesAreCheckedServedAndUsedInEmails() throws Exception {
        ready();
        var gif = new org.springframework.mock.web.MockMultipartFile("invite", "GIF89a and some more bytes".getBytes(StandardCharsets.US_ASCII));
        var text = new org.springframework.mock.web.MockMultipartFile("invite", "<script>alert(1)</script>".getBytes(StandardCharsets.US_ASCII));
        String colours = "#883125,#b37c27,#1a1a18,#ffffff";
        assertEquals("invalid_picture", reason(() -> art.save(7, "logo", colours, new BigDecimal("3.6"), text, gif, gif)));
        assertEquals("invalid_picture", reason(() -> art.save(7, "logo", "red", new BigDecimal("3.6"), gif, gif, gif)));
        assertEquals("partner_not_found", reason(() -> art.save(8, "logo", colours, new BigDecimal("3.6"), gif, gif, gif)));
        String pictures = (String) art.save(7, "logo", colours, new BigDecimal("3.6"), gif, gif, gif).get("pictures");
        String key = pictures.substring(PartnerArtController.PUBLIC.length(), pictures.length() - 1);
        assertArrayEquals(gif.getBytes(), art.picture(key, "open").getBody());
        assertEquals(404, art.picture(key, "token").getStatusCode().value());
        assertEquals(404, art.picture("made-up", "invite").getStatusCode().value());
        String token = invite(null);
        verify(email).sendPartnerInvitation(argThat(mail -> pictures.equals(mail.look().pictures()) && "Fixture Owner".equals(mail.look().signer())));
        assertEquals(List.of("#883125", "#b37c27", "#1a1a18", "#ffffff"), ((java.util.Map<?, ?>) controller.open(new Token(token)).getBody().get("art")).get("colours"));

        db.update("UPDATE partner SET logo_url = 'https://media.example.invalid/locations/partner-logos/a-1.png'");
        when(storage.readImage("locations/partner-logos/a-1.png")).thenReturn(new com.broandbro.qrapp.storage.ImageStorageService.StoredContent(new byte[]{1}, "image/png"));
        assertEquals(1, art.logo(7).getBody().length);
        db.update("UPDATE partner SET logo_url = 'https://media.example.invalid/locations/partner-logos/../secret.png'");
        assertEquals("logo_not_found", reason(() -> art.logo(7)));
    }

    @Test
    void withoutCommissionBankPanAndChequeCanBeLeftOut() {
        ready();
        String token = invite(null);
        assertEquals(false, controller.open(new Token(token)).getBody().get("bankRequired"));
        controller.accept(new Acceptance(token, offer(token), true, "Asha Rao", "Director", picture(true), "Fixture Spaces", null, "Plot 1", "Hyderabad", "Telangana", "500081",
                null, null, null, null, null, null, null, null, "123456"), new MockHttpServletRequest());
        verifyNoInteractions(commissions);
        controller.check(7, new Checks(List.of("company", "signer")));
        controller.approve(7, admin);
    }

    private static final String BODY = """
            1. About this agreement
            This agreement is between Bro & Bro (we, us) and the partner named in it (you).

            2. What we do
            At each location we:
            - collect customer payments;
            - prepare your sales and commission statements.

            3. Your commission
            If a commission is shown at the top, we calculate it on completed orders.

            4. Statements and payment
            We prepare a statement for each calendar month and pay the amount due.

            5. Taxes
            If GST applies to your commission, send us a valid tax invoice.

            6. Confidentiality
            Neither of us shares the other's business information, including commission and sales figures, except with advisers.

            7. Ending the agreement
            Either of us can end this agreement with 30 days' written notice, by email. We pay the commission earned up to the last day.""";

    @Test
    void withoutCommissionNothingAboutMoneyIsSaid() throws Exception {
        db.execute("INSERT INTO partner_location VALUES (1, 7, 3, 'ACTIVE')");
        controller.approveTerms(new Terms(BODY, true, "Fixture Owner", "Designated Partner", picture(true), false), admin);
        assertTrue(((String) controller.terms().get("body")).contains("3. Your commission"), "the full wording is kept for partners who earn one");
        String token = invite(null);
        var opened = controller.open(new Token(token)).getBody();
        String terms = (String) opened.get("terms");
        assertTrue(terms.contains("2. What we do") && terms.contains("- collect customer payments;") && terms.contains("3. Confidentiality") && terms.contains("including sales figures, except") && terms.contains("4. Ending the agreement"), terms);
        silent(terms);
        silent(text(controller.document(new Token(token)).getBody()));
        controller.accept(new Acceptance(token, (String) opened.get("offerHash"), true, "Asha Rao", "Director", picture(true), "Fixture Spaces", null, "Plot 1", "Hyderabad", "Telangana", "500081",
                null, null, null, null, null, null, null, null, "123456"), new MockHttpServletRequest());
        String signed = text(controller.agreement(7).getBody());
        silent(signed);
        assertTrue(signed.contains("Asha Rao") && signed.contains("Fixture Owner") && signed.contains("Mindspace"), signed);
        verify(email).sendSignedAgreement(argThat(mail -> mail.fileName().equals("Bro and Bro partner agreement.pdf")));
    }

    @Test
    void linksSentWithTheOldWordingAreCleanedBeforeSigning() throws Exception {
        db.execute("INSERT INTO partner_location VALUES (1, 7, 3, 'ACTIVE')");
        controller.approveTerms(new Terms(BODY, true, "Fixture Owner", "Designated Partner", picture(true), false), admin);
        String token = invite(null);
        db.update("UPDATE partner_onboarding SET offer_text = ?, offer_hash = ?", "Locations: Mindspace\nCommission: none agreed.\n\nTERMS AND CONDITIONS (version 1)\n\n" + BODY, "a".repeat(64));
        assertEquals("terms_changed_reload", reason(() -> controller.accept(form(token, "a".repeat(64), true, "000000123456"), new MockHttpServletRequest())));
        silent((String) controller.open(new Token(token)).getBody().get("terms"));
        silent(text(controller.document(new Token(token)).getBody()));
        assertNotEquals("a".repeat(64), offer(token));
        assertEquals(offer(token), offer(token));
    }

    private static String text(byte[] file) throws Exception {
        try (var pdf = Loader.loadPDF(file)) { return new PDFTextStripper().getText(pdf).replaceAll("\\s+", " "); }
    }
    private static void silent(String text) {
        for (String word : List.of("commission", "statement", "tax", "version", "bb-prt", "reference", "none agreed", "payout")) assertFalse(text.toLowerCase(java.util.Locale.ROOT).contains(word), word + " in: " + text);
    }

    @Test
    void copiesAreCheckedAndRemembered() {
        ready();
        for (String bad : List.of("no-at-sign", "two@@example.invalid", "a@b", "x@example.invalid,y@example.invalid"))
            assertEquals("invalid_cc", reason(() -> controller.invite(7, new Invite(null, null, List.of(bad), false, false), admin)));
        invite(null);
        assertEquals(List.of("accounts@example.invalid", "legal@example.invalid"), controller.status(7).get("defaultCc"));
    }

    @Test
    void remindersGoOnDayThreeAndSixAndBothLinksWork() {
        ready();
        String first = invite("10");
        var reminders = new PartnerOnboardingReminders(db, email);
        clearInvocations(email);
        reminders.send();
        verifyNoInteractions(email);
        db.update("UPDATE partner_onboarding SET created_at = now() - interval '73 hours'");
        reminders.send();
        reminders.send();
        var sent = org.mockito.ArgumentCaptor.forClass(OperatorEmailService.PartnerMail.class);
        verify(email).sendPartnerInvitation(sent.capture());
        assertTrue(sent.getValue().reminder());
        String second = sent.getValue().link().substring(PartnerOnboardingController.LINK.length());
        assertNotNull(offer(first));
        assertNotNull(offer(second));
        db.update("UPDATE partner_onboarding SET created_at = now() - interval '145 hours'");
        reminders.send();
        reminders.send();
        verify(email, times(2)).sendPartnerInvitation(any());
        controller.cancel(7);
        assertEquals("invitation_invalid_or_expired", reason(() -> controller.open(new Token(first))));
    }

    private static final String WORDING = "1. Notice\nEither of us can end this with 30 days' notice.\n\n2. Internet\nYou provide the internet.\n\nThank you.";
    private String inviteWith(String wording) {
        db.execute("INSERT INTO partner_location VALUES (1, 7, 3, 'ACTIVE')");
        controller.approveTerms(new Terms(wording, true, "Fixture Owner", "Designated Partner", picture(true), false), admin);
        return invite(null);
    }
    private ResponseEntityBody ask(String token, Suggestion... items) { return new ResponseEntityBody(controller.suggest(new Suggestions(token, offer(token), List.of(items))).getBody()); }
    private record ResponseEntityBody(java.util.Map<String, Object> body) {}
    @SuppressWarnings("unchecked")
    private static List<java.util.Map<String, Object>> suggestions(java.util.Map<String, Object> body) { return (List<java.util.Map<String, Object>>) body.get("suggestions"); }
    private long asked(int at) { return db.queryForList("SELECT id FROM partner_suggestion ORDER BY id", Long.class).get(at); }

    @Test
    void aPartnerSuggestsChangesAndSignsWhatWasAgreed() throws Exception {
        String token = inviteWith(WORDING), before = offer(token);
        assertEquals("suggestions_required", reason(() -> controller.suggest(new Suggestions(token, before, List.of()))));
        assertEquals("terms_changed_reload", reason(() -> controller.suggest(new Suggestions(token, "other", List.of(new Suggestion(0, "x", null))))));
        assertEquals("invalid_suggestion", reason(() -> ask(token, new Suggestion(3, "x", null))));
        db.execute("DELETE FROM partner_suggestion");
        var waiting = ask(token, new Suggestion(0, " Make it 60 days ", "We meet monthly"), new Suggestion(1, "You arrange it", null), new Suggestion(null, "Close on Sundays", null)).body();
        assertEquals(true, waiting.get("waiting"));
        assertEquals(List.of("SENT", "SENT", "SENT"), suggestions(waiting).stream().map(item -> item.get("status")).toList());
        verify(email).sendSuggestions(argThat(mail -> mail.partner().equals("Fixture Spaces") && mail.changes().size() == 3 && mail.changes().get(0).part().equals("1. Notice") && mail.changes().get(0).want().equals("Make it 60 days")));
        assertTrue(db.queryForObject("SELECT expires_at > now() + interval '50 days' FROM partner_onboarding", Boolean.class), "the link stays open while they wait");

        // Nothing can be signed, sent again or invited over while we owe an answer.
        assertEquals("suggestions_already_sent", reason(() -> ask(token, new Suggestion(0, "x", null))));
        assertEquals("suggestions_waiting", reason(() -> controller.code(new Token(token))));
        assertEquals("suggestions_waiting", reason(() -> controller.accept(form(token, before, true, "000000123456"), new MockHttpServletRequest())));
        assertEquals("answer_suggestions_first", reason(() -> invite(null)));
        assertNotNull(controller.overview().get(0).get("suggestionsAt"));

        var yes = new Answer(asked(0), true, null, "Either of us can end this with 60 days' notice.\n\nBy email.", null);
        var no = new Answer(asked(1), false, null, null, "Ordering needs it.");
        var added = new Answer(asked(2), true, "Sundays", "The food court is closed on Sundays.", null);
        assertEquals("answer_every_suggestion", reason(() -> controller.answer(7, new Answers(List.of(yes, no), true), admin)));
        assertEquals("signature_confirmation_required", reason(() -> controller.answer(7, new Answers(List.of(yes, no, added), false), admin)));
        db.execute("UPDATE partner_suggestion SET status = 'SENT'"); // Rolled back by the transaction outside this test.
        var answered = controller.answer(7, new Answers(List.of(yes, no, added), true), admin).getBody();
        String link = (String) answered.get("link"), fresh = link.substring(link.indexOf("#token=") + 7);
        verify(email).sendAnswer(argThat(mail -> mail.agreed() == 2 && mail.kept() == 1 && mail.link().equals(link) && mail.recipient().equals("asha@example.invalid")));
        assertEquals("nothing_to_answer", reason(() -> controller.answer(7, new Answers(List.of(yes), true), admin)));

        // Both the first link and the one in the reply open the new wording.
        for (String each : List.of(token, fresh)) {
            var opened = controller.open(new Token(each)).getBody();
            assertEquals("1. Notice\nEither of us can end this with 60 days' notice.\nBy email.\n\n2. Internet\nYou provide the internet.\n\nThank you.\n\n3. Sundays\nThe food court is closed on Sundays.", opened.get("terms"));
            assertEquals(false, opened.get("waiting"));
            assertEquals(List.of("AGREED", "KEPT", "AGREED"), suggestions(opened).stream().map(item -> item.get("status")).toList());
        }
        assertEquals("terms_changed_reload", reason(() -> controller.accept(form(fresh, before, true, "000000123456"), new MockHttpServletRequest())), "the old wording can't be signed any more");
        assertEquals(WORDING, controller.terms().get("body"), "other partners keep the usual agreement");

        // Sent again: the agreed wording and the answers go along.
        String again = invite(null);
        assertTrue(((String) controller.open(new Token(again)).getBody().get("terms")).contains("60 days'"));
        assertEquals(3, suggestions(controller.open(new Token(again)).getBody()).size());
        assertEquals("agreed_changes_would_be_lost", reason(() -> invite("10")));

        controller.accept(form(again, offer(again), true, "000000123456"), new MockHttpServletRequest());
        try (var pdf = Loader.loadPDF(controller.agreement(7).getBody())) {
            String text = new PDFTextStripper().getText(pdf).replaceAll("\\s+", " ");
            assertTrue(text.contains("60 days' notice") && text.contains("closed on Sundays") && !text.contains("30 days' notice"), text);
            assertTrue(text.contains("changes the partner asked for"), text);
        }
    }

    @Test
    void suggestionsCanBeTakenBackAndNothingChangesWhenWeKeepOurs() {
        String token = inviteWith(WORDING), before = offer(token);
        ask(token, new Suggestion(0, "60 days", null));
        var back = controller.withdraw(new Token(token)).getBody();
        assertEquals(false, back.get("waiting"));
        assertTrue(suggestions(back).isEmpty());
        assertEquals("suggestions_answered", reason(() -> controller.withdraw(new Token(token))));
        controller.code(new Token(token)); // Signing is open again.

        ask(token, new Suggestion(0, "60 days", null));
        db.execute("UPDATE partner_onboarding SET created_at = now() - interval '7 days'");
        var reminders = new PartnerOnboardingReminders(db, email);
        clearInvocations(email);
        reminders.send();
        verifyNoInteractions(email); // They wait for us, so no nudge.
        long id = asked(1);
        assertEquals("wording_not_changed", reason(() -> controller.answer(7, new Answers(List.of(new Answer(id, true, null, "Either of us can end this with 30 days' notice.", null)), true), admin)));
        controller.answer(7, new Answers(List.of(new Answer(id, false, null, null, "It suits both of us.")), false), admin);
        assertEquals(before, offer(token));
        reminders.send();
        verify(email, never()).sendPartnerInvitation(any()); // The days count from our answer.
        assertEquals(false, db.queryForObject("SELECT tailored FROM partner_onboarding", Boolean.class));
        for (int i = 0; i < 3; i++) { ask(token, new Suggestion(null, "More " + i, null)); controller.withdraw(new Token(token)); }
        assertEquals("too_many_suggestions", reason(() -> ask(token, new Suggestion(null, "again", null))));
    }
}
