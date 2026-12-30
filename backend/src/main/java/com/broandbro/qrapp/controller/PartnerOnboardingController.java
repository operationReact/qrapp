package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.exception.OtpException;
import com.broandbro.qrapp.exception.WhatsAppDeliveryException;
import com.broandbro.qrapp.otp.PhoneNumberNormalizer;
import com.broandbro.qrapp.partnerfinance.enums.CommissionBasis;
import com.broandbro.qrapp.partnerfinance.service.PartnerAgreementService;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.service.OperatorEmailService;
import com.broandbro.qrapp.service.WhatsAppOtpService;
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Online onboarding for corporate partners. The super admin emails one private link; the partner reads the
 * terms, fills in company details and signs. Bro & Bro's saved signature is already on
 * the agreement. Only the hash of a link is stored. Signing needs a code sent to the partner's own number, since others may be
 * copied on the email. The login is made and emailed later, when the food court opens.
 */
@RestController
@RequestMapping("/api")
public class PartnerOnboardingController {
    static final String COMPANY = "BRO&BRO HOSPITALITY LLP (LLPIN ADA-6061)";
    static final String COMPANY_ADDRESS = "G-1 Satish Residency, Vasanth Nagar Colony, Pragatinagar, Hyderabad - 500090, Telangana, India";
    static final String LINK = "https://broandbro.in/partner-onboarding#token=";
    /** The file name people see. Agreement numbers stay inside the system. */
    private static final String FILE = "Bro and Bro partner agreement";
    /** While a partner waits for our answer their link stays open this long. */
    private static final int WAITING_DAYS = 60, MAX_SUGGESTIONS = 20;
    private static final int LINK_DAYS = 7, FIRST_PASSWORD_DAYS = 7, MAX_COPIES = 10, MAX_CHEQUE = 4_000_000;
    private static final String SUPER_ADMIN = "hasRole('SUPER_ADMIN')";

    private static final Logger log = LoggerFactory.getLogger(PartnerOnboardingController.class);

    private final JdbcTemplate db;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final OperatorEmailService email;
    private final PartnerAgreementService commissions;
    private final WhatsAppOtpService codes;
    private final CompanySignature company;

    public PartnerOnboardingController(JdbcTemplate db, UserRepository users, PasswordEncoder encoder,
                                       OperatorEmailService email, PartnerAgreementService commissions, WhatsAppOtpService codes, CompanySignature company) {
        this.db = db;
        this.users = users;
        this.encoder = encoder;
        this.email = email;
        this.commissions = commissions;
        this.codes = codes;
        this.company = company;
    }

    /** useCompanySignature: sign with the director's signature from the invoices, instead of one drawn here. */
    public record Terms(String body, boolean confirmed, String signerName, String signerTitle, String signature, boolean useCompanySignature) {}
    /** cc: people copied on every email. rememberCc: copy them on future invitations too. renew: a new agreement for a partner who already signed one. */
    public record Invite(BigDecimal ratePercent, CommissionBasis basis, List<String> cc, boolean rememberCc, boolean renew) {}
    public record Checks(List<String> done) {}
    public record Fix(String note) {}
    public record Token(String token) {}
    /** part: which part of the agreement, counted from 0. Without one it asks for a new point. */
    public record Suggestion(Integer part, String want, String why) {}
    public record Suggestions(String token, String offerHash, List<Suggestion> items) {}
    /** Agreed: text is the final wording, with a heading for a new point. Kept as it was: reply says why. */
    public record Answer(long id, boolean agree, String heading, String text, String reply) {}
    public record Answers(List<Answer> answers, boolean signed) {}
    public record Acceptance(String token, String offerHash, boolean accepted, String acceptedName, String acceptedTitle,
                             String signature, String legalName,
                             String businessType, String address, String city, String state, String pincode,
                             String gstin, String pan, String accountHolder, String bankName, String accountNumber,
                             String confirmAccountNumber, String ifsc, String cheque, String code) {}

    // ---- Terms -------------------------------------------------------------------------------------------

    @GetMapping("/admin/partner-terms")
    @PreAuthorize(SUPER_ADMIN)
    public Map<String, Object> terms() {
        var result = new LinkedHashMap<String, Object>(latestTerms());
        var signer = company.current();
        var usual = new LinkedHashMap<String, Object>(Map.of("name", signer.name(), "title", signer.title()));
        if (signer.picture() != null) usual.put("signature", PartnerAgreementSignatures.dataUrl(signer.picture()));
        result.put("company", usual); // Who signs unless the admin chooses otherwise.
        return result;
    }

    private Map<String, Object> latestTerms() {
        var rows = db.queryForList("SELECT id AS version, body, approved_at AS \"approvedAt\", signer_name AS \"signerName\", signer_title AS \"signerTitle\", signature FROM partner_terms ORDER BY id DESC LIMIT 1");
        if (rows.isEmpty()) return Map.of();
        rows.get(0).computeIfPresent("signature", (key, picture) -> PartnerAgreementSignatures.dataUrl((byte[]) picture));
        rows.get(0).put("plainBody", PartnerTerms.withoutMoney((String) rows.get(0).get("body"))); // What a partner without a commission reads.
        return rows.get(0);
    }

    /** Each save is a new version. Links already sent keep the wording they were sent with. */
    @PostMapping("/admin/partner-terms")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public Map<String, Object> approveTerms(@RequestBody Terms request, Authentication auth) {
        if (!request.confirmed()) throw bad("terms_confirmation_required");
        String body = required(request.body(), 30000).replace("\r\n", "\n");
        printable(body);
        if (PartnerTerms.withoutMoney(body).isBlank()) throw bad("terms_need_more_than_money");
        var signer = request.useCompanySignature() ? company.current() : null;
        String name = signer != null ? signer.name() : required(request.signerName(), 160), title = required(request.signerTitle(), 120);
        printable(name + title);
        byte[] picture = signer != null ? signer.picture() : PartnerAgreementSignatures.read(request.signature());
        if (picture == null) throw conflict("company_signature_missing");
        db.update("INSERT INTO partner_terms(body, approved_by, signer_name, signer_title, signature) VALUES (?, ?, ?, ?, ?)",
                body, auth.getName(), name, title, picture);
        return terms();
    }

    // ---- Invitation --------------------------------------------------------------------------------------

    @GetMapping("/v1/partners/{partnerId}/onboarding")
    @PreAuthorize(SUPER_ADMIN)
    public Map<String, Object> status(@PathVariable long partnerId) {
        var result = new LinkedHashMap<String, Object>();
        var rows = db.queryForList("""
                SELECT id, status, contact_name AS "contactName", email, terms_id AS "termsVersion", email_state AS "emailState",
                  created_at AS "sentAt", expires_at AS "expiresAt", expires_at <= now() AS expired, opened_at AS "openedAt",
                  accepted_at AS "acceptedAt", accepted_name AS "acceptedName", accepted_title AS "acceptedTitle", approved_at AS "approvedAt",
                  cc, checks, cheque IS NOT NULL AS "hasCheque", reminders_sent AS "remindersSent", rate_percent AS "ratePercent", commission_basis AS basis,
                  login_sent_at AS "loginSentAt", login_email_state AS "loginEmailState", login_user_id AS "loginUserId",
                  suggestions_at AS "suggestionsAt", answered_at AS "answeredAt", tailored
                FROM partner_onboarding WHERE partner_id = ? AND status <> 'REVOKED' ORDER BY id DESC LIMIT 1
                """, partnerId);
        if (!rows.isEmpty()) {
            var row = rows.get(0);
            row.put("cc", list((String) row.get("cc")));
            row.put("checks", list((String) row.get("checks")));
            row.put("needed", needed(row.get("ratePercent") != null));
            // They haven't chosen their own password yet, so the login can be sent once more.
            Object login = row.remove("loginUserId");
            row.put("loginWaiting", login != null && exists("SELECT EXISTS(SELECT 1 FROM users WHERE id = ? AND first_password_until IS NOT NULL)", login));
        }
        result.put("invitation", rows.isEmpty() ? null : rows.get(0));
        result.put("suggestions", rows.isEmpty() ? List.of() : db.queryForList("""
                SELECT id, round, part, heading, old_text AS "oldText", want, why, status, new_text AS "newText", reply FROM partner_suggestion
                WHERE onboarding_id = ? AND status <> 'WITHDRAWN' ORDER BY round, id
                """, rows.get(0).get("id")));
        result.put("signedBefore", exists("SELECT EXISTS(SELECT 1 FROM partner_onboarding WHERE partner_id = ? AND status = 'COMPLETED')", partnerId));
        result.put("defaultCc", list(db.queryForObject("SELECT cc FROM partner_onboarding_settings WHERE id = 1", String.class)));
        result.put("commission", currentCommission(partnerId));
        result.put("art", PartnerArtController.latest(db, partnerId));
        return result;
    }

    @PostMapping("/v1/partners/{partnerId}/onboarding/invite")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public ResponseEntity<Map<String, Object>> invite(@PathVariable long partnerId, @RequestBody Invite request, Authentication auth) {
        var partner = lockPartner(partnerId);
        if (!"ACTIVE".equals(partner.get("status"))) throw conflict("partner_inactive");
        if (!request.renew() && exists("SELECT EXISTS(SELECT 1 FROM partner_onboarding WHERE partner_id = ? AND status = 'COMPLETED')", partnerId))
            throw conflict("partner_already_onboarded");
        if (exists("SELECT EXISTS(SELECT 1 FROM partner_onboarding WHERE partner_id = ? AND created_at > now() - interval '30 seconds')", partnerId))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "invitation_just_sent");
        var locations = db.queryForList("""
                SELECT l.name FROM partner_location pl JOIN locations l ON l.id = pl.location_id
                WHERE pl.partner_id = ? AND pl.status = 'ACTIVE' ORDER BY l.name
                """, String.class, partnerId);
        if (locations.isEmpty()) throw conflict("partner_location_required");
        var terms = latestTerms();
        if (terms.isEmpty()) throw conflict("partner_terms_required");
        if (terms.get("signerName") == null) throw conflict("partner_terms_signature_required");
        List<String> cc = copies(request.cc(), (String) partner.get("primary_contact_email"));
        String phone = phone((String) partner.get("primary_contact_phone"));
        login(partnerId, phone); // Fails early when the number already belongs to somebody else.

        var current = currentCommission(partnerId);
        BigDecimal rate = null;
        String basis = null;
        if (current != null) {
            rate = (BigDecimal) current.get("ratePercent");
            basis = (String) current.get("basis");
        } else if (request.ratePercent() != null && request.ratePercent().signum() != 0) {
            rate = request.ratePercent();
            if (rate.signum() < 0 || rate.compareTo(BigDecimal.valueOf(100)) > 0 || rate.stripTrailingZeros().scale() > 2) throw bad("invalid_commission");
            if (request.basis() == null) throw bad("commission_basis_required");
            basis = request.basis().name();
        }

        var open = db.queryForList("SELECT * FROM partner_onboarding WHERE partner_id = ? AND status = 'INVITED'", partnerId);
        var earlier = open.isEmpty() ? null : open.get(0);
        if (earlier != null && earlier.get("suggestions_at") != null) throw conflict("answer_suggestions_first");
        // What was agreed with this partner stays agreed when the invitation is sent again.
        boolean tailored = earlier != null && Boolean.TRUE.equals(earlier.get("tailored"));
        if (tailored && (earlier.get("rate_percent") == null) != (rate == null)) throw conflict("agreed_changes_would_be_lost");
        String offer = tailored ? PartnerTerms.offerOf(locations, rate, commissionText(rate, basis), wording(earlier))
                : PartnerTerms.offer(locations, rate, commissionText(rate, basis), (String) terms.get("body"));
        printable(offer);
        db.update("UPDATE partner_onboarding SET status = 'REVOKED', token_hash = NULL, reminder_token_hash = NULL WHERE partner_id = ? AND status = 'INVITED'", partnerId);
        String token = OperatorOnboardingController.issueToken();
        Long id = db.queryForObject("""
                INSERT INTO partner_onboarding(partner_id, terms_id, status, token_hash, expires_at, contact_name, email, phone, locations,
                  rate_percent, commission_basis, new_commission, offer_text, offer_hash, created_by, cc, tailored)
                VALUES (?, ?, 'INVITED', ?, now() + make_interval(days => ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, partnerId, tailored ? earlier.get("terms_id") : terms.get("version"), OperatorOnboardingController.digest(token), LINK_DAYS,
                partner.get("primary_contact_name"), partner.get("primary_contact_email"), phone, String.join("\n", locations),
                rate, basis, rate != null && current == null, offer, hash(offer), auth.getName(), String.join("\n", cc), tailored);
        if (earlier != null) db.update("UPDATE partner_suggestion SET onboarding_id = ? WHERE onboarding_id = ?", id, earlier.get("id"));
        if (request.rememberCc()) db.update("UPDATE partner_onboarding_settings SET cc = ? WHERE id = 1", String.join("\n", cc));

        // Kept in the fragment so the token never reaches server logs or other sites.
        String link = LINK + token;
        var mail = new OperatorEmailService.PartnerMail((String) partner.get("primary_contact_email"), cc,
                (String) partner.get("primary_contact_name"), (String) partner.get("display_name"), locations, link, day(ZonedDateTime.now(BusinessTime.ZONE).plusDays(LINK_DAYS)), false,
                look(db, partnerId, terms.get("signerName"), terms.get("signerTitle")));
        String state = send(() -> email.sendPartnerInvitation(mail));
        db.update("UPDATE partner_onboarding SET email_state = ? WHERE id = ?", state, id);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("link", link, "emailState", state));
    }

    private String send(Runnable mail) {
        try {
            mail.run();
            return "SENT";
        } catch (OperatorEmailService.NotConfigured | OperatorEmailService.ProviderRejected ex) {
            return "FAILED";
        } catch (RuntimeException ex) {
            return "UNCONFIRMED"; // The provider may still have accepted it.
        }
    }

    @PostMapping("/v1/partners/{partnerId}/onboarding/cancel")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public Map<String, Object> cancel(@PathVariable long partnerId) {
        lockPartner(partnerId);
        if (db.update("UPDATE partner_onboarding SET status = 'REVOKED', token_hash = NULL, reminder_token_hash = NULL WHERE partner_id = ? AND status = 'INVITED'", partnerId) != 1)
            throw conflict("no_open_invitation");
        return status(partnerId);
    }

    @GetMapping("/v1/partners/{partnerId}/onboarding/agreement")
    @PreAuthorize(SUPER_ADMIN)
    public ResponseEntity<byte[]> agreement(@PathVariable long partnerId) {
        var rows = db.queryForList("SELECT id, agreement_pdf FROM partner_onboarding WHERE partner_id = ? AND status = 'COMPLETED' ORDER BY id DESC LIMIT 1", partnerId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "agreement_not_found");
        return pdf(FILE, (byte[]) rows.get(0).get("agreement_pdf"));
    }

    // ---- Bro & Bro's check --------------------------------------------------------------------------------

    /** Where every partner stands, for the list of partners. */
    @GetMapping("/admin/partner-onboarding")
    @PreAuthorize(SUPER_ADMIN)
    public List<Map<String, Object>> overview() {
        var rows = db.queryForList("""
                SELECT DISTINCT ON (partner_id) partner_id AS "partnerId", status, opened_at AS "openedAt", expires_at <= now() AS expired, email_state AS "emailState",
                  accepted_at AS "acceptedAt", approved_at AS "approvedAt", checks, rate_percent AS "ratePercent", expires_at AS "expiresAt", contact_name AS "contactName", suggestions_at AS "suggestionsAt"
                FROM partner_onboarding WHERE status <> 'REVOKED' ORDER BY partner_id, id DESC
                """);
        for (var row : rows) {
            row.put("needed", needed(row.get("ratePercent") != null));
            row.put("checks", list((String) row.get("checks")));
        }
        return rows;
    }

    @PostMapping("/v1/partners/{partnerId}/onboarding/checks")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public Map<String, Object> check(@PathVariable long partnerId, @RequestBody Checks request) {
        lockPartner(partnerId);
        var row = waiting(partnerId);
        var needed = needed(row.get("rate_percent") != null);
        var done = needed.stream().filter(key -> request.done() != null && request.done().contains(key)).toList();
        db.update("UPDATE partner_onboarding SET checks = ? WHERE id = ?", String.join("\n", done), row.get("id"));
        return status(partnerId);
    }

    /** The food court is open: makes the partner's login and emails it to them alone. Everything has to be checked first. */
    @PostMapping("/v1/partners/{partnerId}/onboarding/approve")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public ResponseEntity<Map<String, Object>> approve(@PathVariable long partnerId, Authentication auth) {
        if (!"ACTIVE".equals(lockPartner(partnerId).get("status"))) throw conflict("partner_inactive");
        var row = waiting(partnerId);
        if (!list((String) row.get("checks")).containsAll(needed(row.get("rate_percent") != null))) throw conflict("partner_checks_left");
        String phone = (String) row.get("phone"), password = null;
        if (row.get("login_user_id") != null) {
            db.update("UPDATE users SET active = true WHERE id = ?", row.get("login_user_id")); // Signed when partners still chose a password then.
        } else if (!login(partnerId, phone)) {
            password = firstPassword();
            User user = users.saveAndFlush(User.builder().name((String) row.get("contact_name")).phone(phone)
                    .password(encoder.encode(password)).role(UserRole.PARTNER_ADMIN).isAdmin(false).isSuperUser(false)
                    .active(true).termsAccepted(false).mustChangePassword(false).firstPasswordUntil(firstPasswordEnd()).build());
            db.update("""
                    UPDATE users SET default_location_id = (SELECT location_id FROM partner_location
                      WHERE partner_id = ? AND status = 'ACTIVE' ORDER BY id LIMIT 1) WHERE id = ?
                    """, partnerId, user.getId());
            db.update("INSERT INTO partner_user(partner_id, user_id, active, created_at, updated_at, created_by, updated_by) VALUES (?, ?, true, now(), now(), ?, ?)",
                    partnerId, user.getId(), auth.getName(), auth.getName());
            db.update("UPDATE partner_onboarding SET login_user_id = ? WHERE id = ?", user.getId(), row.get("id"));
        }
        db.update("UPDATE partner_onboarding SET approved_at = now(), approved_by = ? WHERE id = ?", auth.getName(), row.get("id"));
        return sendLogin(partnerId, row, password);
    }

    /** Sends the login again with a new first password, while they haven't chosen their own. */
    @PostMapping("/v1/partners/{partnerId}/onboarding/login")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public ResponseEntity<Map<String, Object>> loginAgain(@PathVariable long partnerId) {
        if (!"ACTIVE".equals(lockPartner(partnerId).get("status"))) throw conflict("partner_inactive");
        var rows = db.queryForList("SELECT * FROM partner_onboarding WHERE partner_id = ? AND status = 'COMPLETED' AND approved_at IS NOT NULL AND login_sent_at IS NOT NULL ORDER BY id DESC LIMIT 1", partnerId);
        if (rows.isEmpty()) throw conflict("nothing_to_send");
        var row = rows.get(0);
        if (exists("SELECT login_sent_at > now() - interval '30 seconds' FROM partner_onboarding WHERE id = ?", row.get("id")))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "invitation_just_sent");
        String password = null;
        var user = row.get("login_user_id") == null ? null : users.findById(number(row, "login_user_id")).orElse(null);
        if (user != null && user.getFirstPasswordUntil() != null) {
            password = firstPassword();
            user.setPassword(encoder.encode(password));
            user.setFirstPasswordUntil(firstPasswordEnd());
            user.setToken(null);
            users.saveAndFlush(user);
        } else if ("SENT".equals(row.get("login_email_state"))) throw conflict("login_already_used");
        return sendLogin(partnerId, row, password);
    }

    private ResponseEntity<Map<String, Object>> sendLogin(long partnerId, Map<String, Object> row, String password) {
        var terms = db.queryForList("SELECT signer_name, signer_title FROM partner_terms WHERE id = ?", row.get("terms_id")).get(0);
        var mail = new OperatorEmailService.LoginMail((String) row.get("email"), (String) row.get("contact_name"), partnerName(partnerId),
                list((String) row.get("locations")), (String) row.get("phone"), password, FIRST_PASSWORD_DAYS, look(db, partnerId, terms.get("signer_name"), terms.get("signer_title")));
        String state = send(() -> email.sendLogin(mail));
        db.update("UPDATE partner_onboarding SET login_sent_at = now(), login_email_state = ? WHERE id = ?", state, row.get("id"));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(status(partnerId));
    }

    private static java.time.Instant firstPasswordEnd() { return java.time.Instant.now().plus(java.time.Duration.ofDays(FIRST_PASSWORD_DAYS)); }

    /** Easy to read out and type, without letters and digits that look alike. */
    private static String firstPassword() {
        String letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
        var random = new java.security.SecureRandom();
        var password = new StringBuilder();
        for (int i = 0; i < 12; i++) {
            if (i > 0 && i % 4 == 0) password.append('-');
            password.append(letters.charAt(random.nextInt(letters.length())));
        }
        return password.toString();
    }

    /** Whose pictures and whose name go on this partner's emails. */
    static OperatorEmailService.Look look(JdbcTemplate db, long partnerId, Object signer, Object title) {
        var art = PartnerArtController.latest(db, partnerId);
        return new OperatorEmailService.Look(art == null ? null : (String) art.get("pictures"), (String) signer, (String) title);
    }

    /** Asks the partner about something in their details, by email. */
    @PostMapping("/v1/partners/{partnerId}/onboarding/fix")
    @PreAuthorize(SUPER_ADMIN)
    public Map<String, Object> askToFix(@PathVariable long partnerId, @RequestBody Fix request) {
        var row = waiting(partnerId);
        var mail = new OperatorEmailService.FixMail((String) row.get("email"), (String) row.get("contact_name"), required(request.note(), 1000), look(db, partnerId, null, null));
        String state = send(() -> email.sendFix(mail));
        return Map.of("emailState", state);
    }

    @GetMapping("/v1/partners/{partnerId}/onboarding/cheque")
    @PreAuthorize(SUPER_ADMIN)
    public ResponseEntity<byte[]> cheque(@PathVariable long partnerId) {
        var rows = db.queryForList("SELECT cheque FROM partner_onboarding WHERE partner_id = ? AND cheque IS NOT NULL ORDER BY id DESC LIMIT 1", partnerId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "cheque_not_found");
        byte[] picture = (byte[]) rows.get(0).get("cheque");
        return ResponseEntity.ok().contentType(picture[0] == (byte) 0x89 ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG).cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff").body(picture);
    }

    private Map<String, Object> waiting(long partnerId) {
        var rows = db.queryForList("SELECT * FROM partner_onboarding WHERE partner_id = ? AND status = 'COMPLETED' AND approved_at IS NULL ORDER BY id DESC LIMIT 1", partnerId);
        if (rows.isEmpty()) throw conflict("nothing_to_check");
        return rows.get(0);
    }

    static List<String> needed(boolean commission) { return commission ? List.of("company", "signer", "pan", "bank") : List.of("company", "signer"); }

    // ---- The partner's private link ----------------------------------------------------------------------

    @PostMapping("/public/partner-onboarding/open")
    @Transactional
    public ResponseEntity<Map<String, Object>> open(@RequestBody Token request) {
        var row = byToken(request.token());
        var result = new LinkedHashMap<String, Object>();
        result.put("completed", "COMPLETED".equals(row.get("status")));
        result.put("partnerName", row.get("display_name"));
        result.put("phone", row.get("phone"));
        result.put("contactName", row.get("contact_name"));
        result.put("approved", row.get("approved_at") != null);
        result.put("ratePercent", row.get("rate_percent"));
        result.put("logoUrl", row.get("logo_url"));
        var art = PartnerArtController.latest(db, number(row, "partner_id"));
        if (art != null) result.put("art", Map.of("colours", art.get("colours"), "ratio", art.get("ratio")));
        if (!"COMPLETED".equals(row.get("status"))) {
            db.update("UPDATE partner_onboarding SET opened_at = now() WHERE id = ? AND opened_at IS NULL", row.get("id"));
            result.put("email", row.get("email"));
            result.put("locations", List.of(((String) row.get("locations")).split("\n")));
            result.put("basis", row.get("commission_basis"));
            result.put("terms", wording(row));
            result.put("waiting", row.get("suggestions_at") != null);
            // Their last suggestions: what they wait for, or what we answered. Nothing when they took them back.
            result.put("suggestions", db.queryForList("""
                    SELECT id, part, heading, old_text AS "oldText", want, why, status, new_text AS "newText", reply FROM partner_suggestion
                    WHERE onboarding_id = ? AND status <> 'WITHDRAWN' AND round = (SELECT max(round) FROM partner_suggestion WHERE onboarding_id = ?) ORDER BY id
                    """, row.get("id"), row.get("id")));
            result.put("offerHash", row.get("offer_hash"));
            if (row.get("signer_name") != null) result.put("companySigner", Map.of("name", row.get("signer_name"), "title", row.get("signer_title"),
                    "signature", PartnerAgreementSignatures.dataUrl((byte[]) row.get("company_signature")), "signedAt", companySigned(row)));
            result.put("bankRequired", bankRequired(row));
            result.put("bankKnown", row.get("account_number") != null);
            var details = new LinkedHashMap<String, Object>();
            details.put("legalName", row.get("legal_name"));
            details.put("businessType", row.get("business_type"));
            details.put("address", row.get("registered_address"));
            for (String field : List.of("city", "state", "pincode", "gstin", "pan")) details.put(field, row.get(field));
            result.put("details", details);
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    /** The offer before acceptance, the accepted agreement afterwards. */
    @PostMapping("/public/partner-onboarding/document")
    public ResponseEntity<byte[]> document(@RequestBody Token request) {
        var row = byToken(request.token());
        if ("COMPLETED".equals(row.get("status"))) return pdf(FILE, (byte[]) row.get("agreement_pdf"));
        var facts = new ArrayList<PartnerAgreementPdf.Fact>();
        facts.add(new PartnerAgreementPdf.Fact("Company", COMPANY));
        facts.add(new PartnerAgreementPdf.Fact("Partner", (String) row.get("display_name")));
        offered(row, facts);
        return pdf(FILE + " for review", PartnerAgreementPdf.write(false, facts, wording(row), company(row),
                new PartnerAgreementSignatures.Party((String) row.get("display_name"), null, null, null, null), List.of()));
    }

    /** What was offered: the places, and the commission when there is one. */
    private static void offered(Map<String, Object> row, List<PartnerAgreementPdf.Fact> facts) {
        facts.add(new PartnerAgreementPdf.Fact("Locations", ((String) row.get("locations")).replace("\n", ", ")));
        if (row.get("rate_percent") != null) facts.add(new PartnerAgreementPdf.Fact("Commission", commissionText((BigDecimal) row.get("rate_percent"), (String) row.get("commission_basis"))));
    }

    /** The terms exactly as they were offered. */
    private static String wording(Map<String, Object> row) {
        String offer = (String) row.get("offer_text");
        int start = offer.indexOf("\n\nTERMS AND CONDITIONS");
        return start < 0 ? offer : offer.substring(offer.indexOf("\n\n", start + 2) + 2);
    }

    // ---- Changes the partner asks for ---------------------------------------------------------------------

    /** Everything the partner wants changed, sent together. Signing waits until we have answered. */
    @PostMapping("/public/partner-onboarding/suggest")
    @Transactional
    public ResponseEntity<Map<String, Object>> suggest(@RequestBody Suggestions request) {
        var row = lockedInvitation(request.token());
        if (!Objects.equals(request.offerHash(), row.get("offer_hash"))) throw conflict("terms_changed_reload");
        if (row.get("suggestions_at") != null) throw conflict("suggestions_already_sent");
        var items = request.items() == null ? List.<Suggestion>of() : request.items();
        if (items.isEmpty() || items.size() > MAX_SUGGESTIONS) throw bad("suggestions_required");
        if (exists("SELECT count(DISTINCT round) >= 5 FROM partner_suggestion WHERE onboarding_id = ? AND created_at > now() - interval '1 hour'", row.get("id")))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "too_many_suggestions");
        var parts = PartnerTerms.parts(wording(row));
        int round = db.queryForObject("SELECT coalesce(max(round), 0) + 1 FROM partner_suggestion WHERE onboarding_id = ?", Integer.class, row.get("id"));
        var used = new java.util.HashSet<Integer>();
        var changes = new ArrayList<OperatorEmailService.Change>();
        for (var item : items) {
            if (item == null || item.part() != null && (item.part() < 0 || item.part() >= parts.size() || !used.add(item.part()))) throw bad("invalid_suggestion");
            var part = item.part() == null ? null : parts.get(item.part());
            String want = required(item.want(), 1000), why = optional(item.why(), 500), name = part == null ? null : part.name();
            db.update("INSERT INTO partner_suggestion(onboarding_id, round, part, heading, old_text, want, why) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    row.get("id"), round, item.part(), name, part == null ? null : part.text(), want, why);
            changes.add(new OperatorEmailService.Change(name, want, why, part == null ? null : part.text()));
        }
        db.update("UPDATE partner_onboarding SET suggestions_at = now(), expires_at = now() + make_interval(days => ?) WHERE id = ?", WAITING_DAYS, row.get("id"));
        var mail = new OperatorEmailService.SuggestionsMail((String) row.get("display_name"), (String) row.get("contact_name"), (String) row.get("email"), "the partner agreement", changes, "https://broandbro.in/admin/partners");
        afterCommit("Suggestions for invitation " + row.get("id"), () -> email.sendSuggestions(mail));
        return open(new Token(request.token()));
    }

    /** The partner would rather sign the agreement as it is. */
    @PostMapping("/public/partner-onboarding/withdraw")
    @Transactional
    public ResponseEntity<Map<String, Object>> withdraw(@RequestBody Token request) {
        var row = lockedInvitation(request.token());
        if (row.get("suggestions_at") == null) throw conflict("suggestions_answered");
        db.update("UPDATE partner_suggestion SET status = 'WITHDRAWN' WHERE onboarding_id = ? AND status = 'SENT'", row.get("id"));
        db.update("UPDATE partner_onboarding SET suggestions_at = NULL, expires_at = now() + make_interval(days => ?) WHERE id = ?", LINK_DAYS, row.get("id"));
        return open(request);
    }

    /** Partner first, then the invitation: the same order the admin actions lock in. */
    private Map<String, Object> lockedInvitation(String token) {
        var found = byToken(token);
        if (!"ACTIVE".equals(lockPartner(number(found, "partner_id")).get("status"))) throw conflict("partner_inactive");
        db.queryForList("SELECT id FROM partner_onboarding WHERE id = ? FOR UPDATE", found.get("id"));
        var row = byToken(token);
        if (!"INVITED".equals(row.get("status"))) throw conflict("already_accepted");
        return row;
    }

    /** Our answer to every suggestion at once. Agreed wording changes this partner's agreement only, signed again for Bro & Bro. */
    @PostMapping("/v1/partners/{partnerId}/onboarding/suggestions")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public ResponseEntity<Map<String, Object>> answer(@PathVariable long partnerId, @RequestBody Answers request, Authentication auth) {
        if (!"ACTIVE".equals(lockPartner(partnerId).get("status"))) throw conflict("partner_inactive");
        var rows = db.queryForList("""
                SELECT o.*, t.signer_name, t.signer_title FROM partner_onboarding o JOIN partner_terms t ON t.id = o.terms_id
                WHERE o.partner_id = ? AND o.status = 'INVITED' AND o.suggestions_at IS NOT NULL FOR UPDATE OF o
                """, partnerId);
        if (rows.isEmpty()) throw conflict("nothing_to_answer");
        var row = rows.get(0);
        var asked = db.queryForList("SELECT * FROM partner_suggestion WHERE onboarding_id = ? AND status = 'SENT' ORDER BY id", row.get("id"));
        var answers = new java.util.HashMap<Long, Answer>();
        for (var answer : request.answers() == null ? List.<Answer>of() : request.answers()) if (answer != null) answers.put(answer.id(), answer);
        if (answers.size() != asked.size() || !asked.stream().allMatch(item -> answers.containsKey(number(item, "id")))) throw bad("answer_every_suggestion");

        String old = wording(row);
        var parts = PartnerTerms.parts(old);
        int agreed = 0;
        for (var item : asked) {
            var answer = answers.get(number(item, "id"));
            String heading = (String) item.get("heading"), text = null, reply = null;
            if (answer.agree()) {
                // A blank line starts a new part, so a part never has one inside.
                text = required(answer.text(), 8000).replace("\r\n", "\n").replaceAll("\n\\s*\n", "\n").strip();
                if (item.get("part") != null) {
                    int at = ((Number) item.get("part")).intValue();
                    if (text.equals(parts.get(at).text())) throw bad("wording_not_changed");
                    parts.set(at, new PartnerTerms.Part(parts.get(at).heading(), text));
                } else {
                    int next = PartnerTerms.nextNumber(parts);
                    heading = (next == 0 ? "" : next + ". ") + required(answer.heading(), 70).replaceAll("\\s+", " ");
                    parts.add(new PartnerTerms.Part(heading, text));
                }
                agreed++;
            } else reply = required(answer.reply(), 1000);
            db.update("UPDATE partner_suggestion SET status = ?, heading = ?, new_text = ?, reply = ?, answered_at = now(), answered_by = ? WHERE id = ?",
                    answer.agree() ? "AGREED" : "KEPT", heading, text, reply, auth.getName(), item.get("id"));
        }
        if (agreed > 0) {
            if (!request.signed()) throw bad("signature_confirmation_required");
            String offer = (String) row.get("offer_text");
            offer = offer.substring(0, offer.length() - old.length()) + PartnerTerms.join(parts);
            printable(offer);
            db.update("UPDATE partner_onboarding SET offer_text = ?, offer_hash = ?, tailored = true, offer_signed_at = now() WHERE id = ?", offer, hash(offer), row.get("id"));
        }
        String token = OperatorOnboardingController.issueToken(), link = LINK + token;
        var mail = new OperatorEmailService.AnswerMail((String) row.get("email"), list((String) row.get("cc")), (String) row.get("contact_name"), partnerName(partnerId), link,
                day(ZonedDateTime.now(BusinessTime.ZONE).plusDays(LINK_DAYS)), agreed, asked.size() - agreed, look(db, partnerId, row.get("signer_name"), row.get("signer_title")));
        String state = send(() -> email.sendAnswer(mail));
        db.update("""
                UPDATE partner_onboarding SET suggestions_at = NULL, answered_at = now(), reminders_sent = 0, answer_token_hash = ?, email_state = ?,
                  expires_at = now() + make_interval(days => ?) WHERE id = ?
                """, OperatorOnboardingController.digest(token), state, LINK_DAYS, row.get("id"));
        var result = new LinkedHashMap<>(status(partnerId));
        result.put("link", link);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    /** Sends the signing code to the number on the invitation, whoever opened the link. */
    @PostMapping("/public/partner-onboarding/code")
    public Map<String, Object> code(@RequestBody Token request) {
        var row = byToken(request.token());
        if (!"INVITED".equals(row.get("status"))) throw conflict("already_accepted");
        if (row.get("suggestions_at") != null) throw conflict("suggestions_waiting");
        try {
            codes.requestPartnerSigningOtp((String) row.get("phone"));
        } catch (WhatsAppDeliveryException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "code_not_sent");
        }
        return Map.of("sent", true);
    }

    // A wrong code has to be counted, so it must not undo the count.
    @PostMapping("/public/partner-onboarding/accept")
    @Transactional(noRollbackFor = OtpException.class)
    public Map<String, Object> accept(@RequestBody Acceptance request, HttpServletRequest http) {
        var found = byToken(request.token());
        long partnerId = number(found, "partner_id");
        // Partner first, then the invitation: the same order the admin actions lock in.
        var partner = lockPartner(partnerId);
        if (!"ACTIVE".equals(partner.get("status"))) throw conflict("partner_inactive");
        db.queryForList("SELECT id FROM partner_onboarding WHERE id = ? FOR UPDATE", found.get("id"));
        var row = byToken(request.token());
        if (!"INVITED".equals(row.get("status"))) throw conflict("already_accepted");
        if (row.get("suggestions_at") != null) throw conflict("suggestions_waiting");
        if (!request.accepted()) throw bad("acceptance_required");
        if (!Objects.equals(request.offerHash(), row.get("offer_hash"))) throw conflict("terms_changed_reload");

        String signer = required(request.acceptedName(), 160), title = required(request.acceptedTitle(), 120);
        byte[] signature = PartnerAgreementSignatures.read(request.signature());
        String legalName = required(request.legalName(), 200);
        String type = optional(request.businessType(), 100), address = required(request.address(), 1000);
        String city = required(request.city(), 120), state = required(request.state(), 120);
        String pincode = matching(required(request.pincode(), 6), "[0-9]{6}", "invalid_pincode");
        String gstin = matching(upper(request.gstin(), 15), "[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]", "invalid_gstin");
        String pan = matching(upper(request.pan(), 10), "[A-Z]{5}[0-9]{4}[A-Z]", "invalid_pan");
        boolean paid = row.get("rate_percent") != null;
        if (paid && pan == null) throw bad("pan_required");
        String account = matching(optional(request.accountNumber(), 34), "[0-9]{6,34}", "invalid_account_number");
        byte[] cheque = cheque(request.cheque());
        if (cheque == null && bankRequired(row)) throw bad("cheque_required");
        String holder = null, bank = null, ifsc = null;
        if (account == null && bankRequired(row)) throw bad("bank_details_required");
        if (account != null) {
            if (!account.equals(optional(request.confirmAccountNumber(), 34))) throw bad("account_numbers_do_not_match");
            holder = required(request.accountHolder(), 160);
            bank = required(request.bankName(), 160);
            ifsc = matching(required(upper(request.ifsc(), 11), 11), "[A-Z]{4}0[A-Z0-9]{6}", "invalid_ifsc");
        }

        String phone = (String) row.get("phone");
        if (Boolean.TRUE.equals(row.get("new_commission")) && currentCommission(partnerId) != null) throw conflict("commission_changed_ask_for_new_link");
        // Last, so a mistake above never uses up the code.
        codes.verifyPartnerSigningOtp(phone, matching(required(request.code(), 6), "[0-9]{6}", "invalid_otp"));

        String when = moment(ZonedDateTime.now(BusinessTime.ZONE));
        String ip = address(http);
        String place = address + ", " + city + ", " + state + " - " + pincode, shown = (String) row.get("display_name");
        var facts = new ArrayList<PartnerAgreementPdf.Fact>();
        facts.add(new PartnerAgreementPdf.Fact("Company", COMPANY));
        facts.add(new PartnerAgreementPdf.Fact("Address", COMPANY_ADDRESS));
        facts.add(new PartnerAgreementPdf.Fact("Partner", legalName.equalsIgnoreCase(shown) ? legalName : legalName + " (" + shown + ")"));
        facts.add(new PartnerAgreementPdf.Fact("Address", place.replaceAll("\\s+", " ")));
        if (gstin != null) facts.add(new PartnerAgreementPdf.Fact("GSTIN", gstin));
        if (pan != null) facts.add(new PartnerAgreementPdf.Fact("PAN", pan));
        facts.add(new PartnerAgreementPdf.Fact("Contact", row.get("contact_name") + ", " + phone + ", " + row.get("email")));
        if (paid && account != null) facts.add(new PartnerAgreementPdf.Fact("Payout account", bank + ", ending " + account.substring(account.length() - 4) + ", " + ifsc));
        offered(row, facts);
        var record = new ArrayList<>(List.of("The partner signed through the private link sent for " + row.get("email") + (ip == null ? "." : ", from internet address " + ip + "."),
                "Confirmed with a one-time code sent on WhatsApp to the number ending " + phone.substring(phone.length() - 4) + "."));
        if (Boolean.TRUE.equals(row.get("tailored"))) record.add("The wording includes changes the partner asked for and Bro & Bro agreed to before signing.");
        byte[] file = PartnerAgreementPdf.write(true, facts, wording(row), company(row),
                new PartnerAgreementSignatures.Party(legalName, signer, title, signature, when),
                record);

        db.update("""
                UPDATE partner SET legal_name = ?, business_type = coalesce(?, business_type), registered_address = ?, city = ?, state = ?, pincode = ?,
                  gstin = ?, gst_registered = ?, pan = ?, account_holder_name = coalesce(?, account_holder_name), bank_name = coalesce(?, bank_name),
                  account_number = coalesce(?, account_number), ifsc = coalesce(?, ifsc), updated_at = now(), updated_by = 'partner-onboarding', version = version + 1
                WHERE id = ?
                """, legalName, type, address, city, state, pincode, gstin, gstin != null, pan, holder, bank, account, ifsc, partnerId);
        String actor = (String) row.get("created_by");
        if (Boolean.TRUE.equals(row.get("new_commission"))) {
            commissions.createAccepted(partnerId, (BigDecimal) row.get("rate_percent"), CommissionBasis.valueOf((String) row.get("commission_basis")),
                    users.findByPhone(actor).orElseThrow(() -> conflict("ask_for_new_link")), "Accepted online: " + reference(row));
        }
        db.update("""
                UPDATE partner_onboarding SET status = 'COMPLETED', accepted_at = now(), accepted_name = ?, accepted_title = ?, signature = ?, accepted_ip = ?, agreement_pdf = ?,
                  agreement_hash = ?, cheque = ?, expires_at = greatest(expires_at, now() + interval '7 days') WHERE id = ?
                """, signer, title, signature, ip, file, OperatorAgreementController.hash(file), cheque, row.get("id"));
        var mail = new OperatorEmailService.SignedAgreementMail((String) row.get("email"), list((String) row.get("cc")), (String) row.get("contact_name"),
                (String) row.get("display_name"), list((String) row.get("locations")), FILE + ".pdf", file, look(db, partnerId, row.get("signer_name"), row.get("signer_title")));
        afterCommit("Signed agreement " + mail.fileName(), () -> email.sendSignedAgreement(mail));
        return Map.of("completed", true);
    }

    /** Sent only once everything is saved. A failed email never undoes a signature or an approval; the PDF stays downloadable. */
    private void afterCommit(String what, Runnable mail) {
        Runnable send = () -> {
            try {
                mail.run();
            } catch (RuntimeException ex) {
                log.warn("{} was not emailed: {}", what, ex.getClass().getSimpleName());
            }
        };
        if (!TransactionSynchronizationManager.isSynchronizationActive()) { send.run(); return; }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() { CompletableFuture.runAsync(send); }
        });
    }

    // ---- Helpers -----------------------------------------------------------------------------------------

    /** Without this the app-wide handler would turn every refusal into a server error. */
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> refused(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", String.valueOf(ex.getReason())));
    }

    @ExceptionHandler(OtpException.class)
    ResponseEntity<Map<String, String>> wrongCode(OtpException ex) {
        return ResponseEntity.badRequest().body(Map.of("message", String.valueOf(ex.getMessage())));
    }

    private Map<String, Object> byToken(String token) {
        String digest = OperatorOnboardingController.digest(token);
        var rows = db.queryForList("""
                SELECT o.*, t.body, t.signer_name, t.signer_title, t.signature AS company_signature, p.display_name, p.logo_url, p.legal_name, p.business_type, p.registered_address, p.city, p.state, p.pincode,
                  p.gstin, p.pan, p.account_number
                FROM partner_onboarding o JOIN partner_terms t ON t.id = o.terms_id JOIN partner p ON p.id = o.partner_id
                WHERE (o.token_hash = ? OR o.reminder_token_hash = ? OR o.answer_token_hash = ?) AND o.expires_at > now() AND o.status IN ('INVITED', 'COMPLETED')
                """, digest, digest, digest);
        if (rows.size() != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "invitation_invalid_or_expired");
        return cleaned(rows.get(0));
    }

    /** Links sent before the wording was cleaned up, and not signed yet, read the same as new ones. */
    private Map<String, Object> cleaned(Map<String, Object> row) {
        String old = (String) row.get("offer_text");
        if (!"INVITED".equals(row.get("status")) || !old.contains(PartnerTerms.OLD_HEADING)) return row;
        var rate = (BigDecimal) row.get("rate_percent");
        String offer = PartnerTerms.offer(List.of(((String) row.get("locations")).split("\n")), rate, commissionText(rate, (String) row.get("commission_basis")), (String) row.get("body"));
        db.update("UPDATE partner_onboarding SET offer_text = ?, offer_hash = ? WHERE id = ? AND status = 'INVITED'", offer, hash(offer), row.get("id"));
        row.put("offer_text", offer);
        row.put("offer_hash", hash(offer));
        return row;
    }

    private String partnerName(long id) { return db.queryForObject("SELECT display_name FROM partner WHERE id = ?", String.class, id); }

    private Map<String, Object> lockPartner(long id) {
        var rows = db.queryForList("SELECT * FROM partner WHERE id = ? FOR UPDATE", id);
        if (rows.size() != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "partner_not_found");
        return rows.get(0);
    }

    private Map<String, Object> currentCommission(long partnerId) {
        var today = BusinessTime.today();
        var rows = db.queryForList("""
                SELECT rate_percent AS "ratePercent", commission_basis AS basis FROM partner_commission_agreement
                WHERE partner_id = ? AND status = 'ACTIVE' AND effective_from <= ? AND (effective_to IS NULL OR effective_to >= ?) LIMIT 1
                """, partnerId, today, today);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** True when this number can already sign in for this partner; refuses numbers that belong to anyone else. */
    private boolean login(long partnerId, String phone) {
        var user = users.findByPhone(phone).or(() -> users.findByPhone(phone.substring(3)));
        if (user.isEmpty()) return false;
        if (exists("SELECT EXISTS(SELECT 1 FROM partner_user WHERE partner_id = ? AND user_id = ? AND active)", partnerId, user.get().getId())) return true;
        throw conflict("phone_taken");
    }

    private static boolean bankRequired(Map<String, Object> row) {
        return row.get("rate_percent") != null && row.get("account_number") == null;
    }

    private boolean exists(String sql, Object... args) {
        return Boolean.TRUE.equals(db.queryForObject(sql, Boolean.class, args));
    }

    static List<String> list(String lines) { return lines == null || lines.isBlank() ? List.of() : List.of(lines.split("\n")); }
    static String day(ZonedDateTime at) { return at.format(DateTimeFormatter.ofPattern("d MMMM", Locale.ENGLISH)); }

    /** The people to copy, each once, without the partner. */
    static List<String> copies(List<String> wanted, String partner) {
        var result = new java.util.LinkedHashSet<String>();
        for (String entry : wanted == null ? List.<String>of() : wanted) {
            String address = entry == null ? "" : entry.trim().toLowerCase(Locale.ROOT);
            if (address.isEmpty() || address.equalsIgnoreCase(partner)) continue;
            if (address.length() > 254 || !address.matches("[^\\s@,;<>\"]+@[^\\s@,;<>\"]+\\.[^\\s@,;<>\".]{2,}")) throw bad("invalid_cc");
            result.add(address);
        }
        if (result.size() > MAX_COPIES) throw bad("too_many_cc");
        return List.copyOf(result);
    }

    /** A photo from the partner's phone. Only stored and shown back, never opened here. */
    private static byte[] cheque(String dataUrl) {
        if (dataUrl == null || dataUrl.isBlank()) return null;
        if (dataUrl.length() > MAX_CHEQUE * 4L / 3 + 100) throw bad("cheque_too_big");
        var match = java.util.regex.Pattern.compile("data:image/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)").matcher(dataUrl);
        try {
            byte[] bytes = match.matches() ? java.util.Base64.getDecoder().decode(match.group(1)) : new byte[0];
            boolean png = bytes.length > 8 && bytes[0] == (byte) 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G';
            boolean jpeg = bytes.length > 8 && bytes[0] == (byte) 0xFF && bytes[1] == (byte) 0xD8 && bytes[2] == (byte) 0xFF;
            if (png || jpeg) return bytes;
        } catch (IllegalArgumentException ignored) { /* Not a picture. */ }
        throw bad("invalid_cheque");
    }

    static String commissionText(BigDecimal rate, String basis) {
        if (rate == null) return null;
        String of = switch (CommissionBasis.valueOf(basis)) {
            case GROSS_SALES -> "the menu value of completed orders, before discounts";
            case NET_SALES -> "the amount customers paid for completed orders, after removing tax and refunds";
            case ELIGIBLE_SALES -> "the amount customers paid for completed orders, after removing tax and refunds and leaving out pre-orders";
        };
        return rate.stripTrailingZeros().toPlainString() + "% of " + of + ", at the locations above.";
    }

    private static String reference(Map<String, Object> row) { return "BB-PRT-" + row.get("partner_id") + "-" + row.get("id"); }
    static String moment(ZonedDateTime at) { return at.format(DateTimeFormatter.ofPattern("d MMMM yyyy, h:mm a", Locale.ENGLISH)) + " IST"; }
    /** Bro & Bro signs when the invitation goes out. Links sent before signatures existed have none to show. */
    private static PartnerAgreementSignatures.Party company(Map<String, Object> row) {
        return new PartnerAgreementSignatures.Party(COMPANY, row.get("signer_name") == null ? "Issued electronically by Bro & Bro" : (String) row.get("signer_name"),
                (String) row.get("signer_title"), (byte[]) row.get("company_signature"),
                moment(((java.sql.Timestamp) companySigned(row)).toInstant().atZone(BusinessTime.ZONE)));
    }
    private static Object companySigned(Map<String, Object> row) { return row.get("offer_signed_at") != null ? row.get("offer_signed_at") : row.get("created_at"); }
    private static String hash(String text) { return OperatorAgreementController.hash(text.getBytes(StandardCharsets.UTF_8)); }
    /** Makes sure the wording can be printed before anyone relies on it. */
    static byte[] printable(String text) { return OperatorAgreementController.pdf(text); }

    static ResponseEntity<byte[]> pdf(String name, byte[] bytes) {
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + ".pdf\"").header("X-Content-Type-Options", "nosniff").body(bytes);
    }

    /** The last forwarded entry is the one our own proxy added; earlier ones can be made up by the sender. */
    static String address(HttpServletRequest http) {
        if (http == null) return null;
        String forwarded = http.getHeader("X-Forwarded-For");
        String value = forwarded == null || forwarded.isBlank() ? http.getRemoteAddr() : forwarded.substring(forwarded.lastIndexOf(',') + 1).trim();
        return value != null && value.matches("[0-9A-Fa-f.:]{3,64}") ? value : null;
    }

    private static String phone(String raw) {
        try { return PhoneNumberNormalizer.normalize(raw); } catch (RuntimeException ex) { throw bad("invalid_phone_number"); }
    }
    private static long number(Map<String, Object> row, String field) { return ((Number) row.get(field)).longValue(); }
    private static String optional(String value, int max) {
        if (value == null || value.isBlank()) return null;
        String text = value.trim();
        if (text.length() > max) throw bad("field_too_long");
        return text;
    }
    private static String required(String value, int max) {
        String text = optional(value, max);
        if (text == null) throw bad("required_information_missing");
        return text;
    }
    private static String upper(String value, int max) {
        String text = optional(value, max);
        return text == null ? null : text.toUpperCase(Locale.ROOT);
    }
    private static String matching(String value, String pattern, String reason) {
        if (value != null && !value.matches(pattern)) throw bad(reason);
        return value;
    }
    private static ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason); }
    private static ResponseStatusException conflict(String reason) { return new ResponseStatusException(HttpStatus.CONFLICT, reason); }
}
