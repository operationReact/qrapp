package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.otp.PhoneNumberNormalizer;
import com.broandbro.qrapp.partnerfinance.enums.CommissionBasis;
import com.broandbro.qrapp.partnerfinance.service.PartnerAgreementService;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.service.OperatorEmailService;
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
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
 * terms, fills in company and bank details, signs, and gets a login. Bro & Bro's saved signature is already on
 * the agreement. Only the hash of a link is stored.
 */
@RestController
@RequestMapping("/api")
public class PartnerOnboardingController {
    static final String COMPANY = "BRO&BRO HOSPITALITY LLP (LLPIN ADA-6061)";
    static final String COMPANY_ADDRESS = "G-1 Satish Residency, Vasanth Nagar Colony, Pragatinagar, Hyderabad - 500090, Telangana, India";
    private static final int LINK_DAYS = 7;
    private static final String SUPER_ADMIN = "hasRole('SUPER_ADMIN')";

    private static final Logger log = LoggerFactory.getLogger(PartnerOnboardingController.class);

    private final JdbcTemplate db;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final OperatorEmailService email;
    private final PartnerAgreementService commissions;

    public PartnerOnboardingController(JdbcTemplate db, UserRepository users, PasswordEncoder encoder,
                                       OperatorEmailService email, PartnerAgreementService commissions) {
        this.db = db;
        this.users = users;
        this.encoder = encoder;
        this.email = email;
        this.commissions = commissions;
    }

    public record Terms(String body, boolean confirmed, String signerName, String signerTitle, String signature) {}
    public record Invite(BigDecimal ratePercent, CommissionBasis basis) {}
    public record Token(String token) {}
    public record Acceptance(String token, String offerHash, boolean accepted, String acceptedName, String acceptedTitle,
                             String signature, String legalName,
                             String businessType, String address, String city, String state, String pincode,
                             String gstin, String pan, String accountHolder, String bankName, String accountNumber,
                             String confirmAccountNumber, String ifsc, String password) {}

    // ---- Terms -------------------------------------------------------------------------------------------

    @GetMapping("/admin/partner-terms")
    @PreAuthorize(SUPER_ADMIN)
    public Map<String, Object> terms() {
        var rows = db.queryForList("SELECT id AS version, body, approved_at AS \"approvedAt\", signer_name AS \"signerName\", signer_title AS \"signerTitle\", signature FROM partner_terms ORDER BY id DESC LIMIT 1");
        if (rows.isEmpty()) return Map.of();
        rows.get(0).computeIfPresent("signature", (key, picture) -> PartnerAgreementSignatures.dataUrl((byte[]) picture));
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
        String name = required(request.signerName(), 160), title = required(request.signerTitle(), 120);
        printable(name + title);
        db.update("INSERT INTO partner_terms(body, approved_by, signer_name, signer_title, signature) VALUES (?, ?, ?, ?, ?)",
                body, auth.getName(), name, title, PartnerAgreementSignatures.read(request.signature()));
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
                  accepted_at AS "acceptedAt", accepted_name AS "acceptedName", rate_percent AS "ratePercent", commission_basis AS basis
                FROM partner_onboarding WHERE partner_id = ? AND status <> 'REVOKED' ORDER BY id DESC LIMIT 1
                """, partnerId);
        result.put("invitation", rows.isEmpty() ? null : rows.get(0));
        result.put("commission", currentCommission(partnerId));
        return result;
    }

    @PostMapping("/v1/partners/{partnerId}/onboarding/invite")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public ResponseEntity<Map<String, Object>> invite(@PathVariable long partnerId, @RequestBody Invite request, Authentication auth) {
        var partner = lockPartner(partnerId);
        if (!"ACTIVE".equals(partner.get("status"))) throw conflict("partner_inactive");
        if (exists("SELECT EXISTS(SELECT 1 FROM partner_onboarding WHERE partner_id = ? AND status = 'COMPLETED')", partnerId))
            throw conflict("partner_already_onboarded");
        if (exists("SELECT EXISTS(SELECT 1 FROM partner_onboarding WHERE partner_id = ? AND created_at > now() - interval '30 seconds')", partnerId))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "invitation_just_sent");
        var locations = db.queryForList("""
                SELECT l.name FROM partner_location pl JOIN locations l ON l.id = pl.location_id
                WHERE pl.partner_id = ? AND pl.status = 'ACTIVE' ORDER BY l.name
                """, String.class, partnerId);
        if (locations.isEmpty()) throw conflict("partner_location_required");
        var terms = terms();
        if (terms.isEmpty()) throw conflict("partner_terms_required");
        if (terms.get("signerName") == null) throw conflict("partner_terms_signature_required");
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

        String offer = "Locations: " + String.join(", ", locations) + "\n" + commissionText(rate, basis)
                + "\n\nTERMS AND CONDITIONS (version " + terms.get("version") + ")\n\n" + terms.get("body");
        printable(offer);
        db.update("UPDATE partner_onboarding SET status = 'REVOKED', token_hash = NULL WHERE partner_id = ? AND status = 'INVITED'", partnerId);
        String token = OperatorOnboardingController.issueToken();
        Long id = db.queryForObject("""
                INSERT INTO partner_onboarding(partner_id, terms_id, status, token_hash, expires_at, contact_name, email, phone, locations,
                  rate_percent, commission_basis, new_commission, offer_text, offer_hash, created_by)
                VALUES (?, ?, 'INVITED', ?, now() + make_interval(days => ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, partnerId, terms.get("version"), OperatorOnboardingController.digest(token), LINK_DAYS,
                partner.get("primary_contact_name"), partner.get("primary_contact_email"), phone, String.join("\n", locations),
                rate, basis, rate != null && current == null, offer, hash(offer), auth.getName());

        // Kept in the fragment so the token never reaches server logs or other sites.
        String link = "https://broandbro.in/partner-onboarding#token=" + token;
        String state = send(new OperatorEmailService.PartnerMail((String) partner.get("primary_contact_email"),
                (String) partner.get("primary_contact_name"), (String) partner.get("display_name"), locations, link, LINK_DAYS));
        db.update("UPDATE partner_onboarding SET email_state = ? WHERE id = ?", state, id);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("link", link, "emailState", state));
    }

    private String send(OperatorEmailService.PartnerMail mail) {
        try {
            email.sendPartnerInvitation(mail);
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
        if (db.update("UPDATE partner_onboarding SET status = 'REVOKED', token_hash = NULL WHERE partner_id = ? AND status = 'INVITED'", partnerId) != 1)
            throw conflict("no_open_invitation");
        return status(partnerId);
    }

    @GetMapping("/v1/partners/{partnerId}/onboarding/agreement")
    @PreAuthorize(SUPER_ADMIN)
    public ResponseEntity<byte[]> agreement(@PathVariable long partnerId) {
        var rows = db.queryForList("SELECT id, agreement_pdf FROM partner_onboarding WHERE partner_id = ? AND status = 'COMPLETED' ORDER BY id DESC LIMIT 1", partnerId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "agreement_not_found");
        return pdf(reference(rows.get(0)), (byte[]) rows.get(0).get("agreement_pdf"));
    }

    // ---- The partner's private link ----------------------------------------------------------------------

    @PostMapping("/public/partner-onboarding/open")
    @Transactional
    public ResponseEntity<Map<String, Object>> open(@RequestBody Token request) {
        var row = byToken(request.token());
        var result = new LinkedHashMap<String, Object>();
        result.put("completed", "COMPLETED".equals(row.get("status")));
        result.put("partnerName", row.get("display_name"));
        result.put("phone", row.get("phone"));
        if (!"COMPLETED".equals(row.get("status"))) {
            db.update("UPDATE partner_onboarding SET opened_at = now() WHERE id = ? AND opened_at IS NULL", row.get("id"));
            result.put("contactName", row.get("contact_name"));
            result.put("email", row.get("email"));
            result.put("locations", List.of(((String) row.get("locations")).split("\n")));
            result.put("ratePercent", row.get("rate_percent"));
            result.put("basis", row.get("commission_basis"));
            result.put("terms", row.get("body"));
            result.put("offerHash", row.get("offer_hash"));
            if (row.get("signer_name") != null) result.put("companySigner", Map.of("name", row.get("signer_name"), "title", row.get("signer_title"),
                    "signature", PartnerAgreementSignatures.dataUrl((byte[]) row.get("company_signature")), "signedAt", row.get("created_at")));
            result.put("hasLogin", login(number(row, "partner_id"), (String) row.get("phone")));
            result.put("bankRequired", bankRequired(row));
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
        if ("COMPLETED".equals(row.get("status"))) return pdf(reference(row), (byte[]) row.get("agreement_pdf"));
        byte[] offer = OperatorAgreementController.pdf("PARTNER AGREEMENT - FOR REVIEW, NOT YET SIGNED BY THE PARTNER\nReference: "
                + reference(row) + "\n\nCompany: " + COMPANY + "\nPartner: " + row.get("display_name") + "\n\n" + row.get("offer_text"));
        return pdf(reference(row) + "-for-review", PartnerAgreementSignatures.addPage(offer, reference(row), company(row),
                new PartnerAgreementSignatures.Party((String) row.get("display_name"), null, null, null, null), List.of()));
    }

    @PostMapping("/public/partner-onboarding/accept")
    @Transactional
    public Map<String, Object> accept(@RequestBody Acceptance request, HttpServletRequest http) {
        var found = byToken(request.token());
        long partnerId = number(found, "partner_id");
        // Partner first, then the invitation: the same order the admin actions lock in.
        var partner = lockPartner(partnerId);
        if (!"ACTIVE".equals(partner.get("status"))) throw conflict("partner_inactive");
        db.queryForList("SELECT id FROM partner_onboarding WHERE id = ? FOR UPDATE", found.get("id"));
        var row = byToken(request.token());
        if (!"INVITED".equals(row.get("status"))) throw conflict("already_accepted");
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
        String account = matching(optional(request.accountNumber(), 34), "[0-9]{6,34}", "invalid_account_number");
        String holder = null, bank = null, ifsc = null;
        if (account == null && bankRequired(row)) throw bad("bank_details_required");
        if (account != null) {
            if (!account.equals(optional(request.confirmAccountNumber(), 34))) throw bad("account_numbers_do_not_match");
            holder = required(request.accountHolder(), 160);
            bank = required(request.bankName(), 160);
            ifsc = matching(required(upper(request.ifsc(), 11), 11), "[A-Z]{4}0[A-Z0-9]{6}", "invalid_ifsc");
        }

        String phone = (String) row.get("phone");
        boolean hasLogin = login(partnerId, phone);
        if (!hasLogin && (request.password() == null || request.password().length() < 10
                || request.password().getBytes(StandardCharsets.UTF_8).length > 72)) throw bad("password_10_to_72");

        String when = moment(ZonedDateTime.now(BusinessTime.ZONE));
        String ip = address(http);
        String document = "PARTNER AGREEMENT\nReference: " + reference(row) + "\nSigned: " + when
                + "\n\nCompany: " + COMPANY + "\nRegistered address: " + COMPANY_ADDRESS
                + "\n\nPartner: " + legalName + (legalName.equalsIgnoreCase((String) row.get("display_name")) ? "" : " (" + row.get("display_name") + ")")
                + "\nRegistered address: " + address + ", " + city + ", " + state + " - " + pincode
                + (gstin == null ? "" : "\nGSTIN: " + gstin) + (pan == null ? "" : "\nPAN: " + pan)
                + "\nContact: " + row.get("contact_name") + ", " + phone + ", " + row.get("email")
                + (account == null ? "" : "\nPayout account: " + bank + ", ending " + account.substring(account.length() - 4) + ", " + ifsc)
                + "\n\n" + row.get("offer_text") + "\n";
        byte[] file = PartnerAgreementSignatures.addPage(printable(document), reference(row), company(row),
                new PartnerAgreementSignatures.Party(legalName, signer, title, signature, when),
                List.of("The partner signed through the private link sent for " + row.get("email") + (ip == null ? "." : ", from internet address " + ip + "."),
                        "Fingerprint of the terms shown (SHA-256): " + row.get("offer_hash")));

        db.update("""
                UPDATE partner SET legal_name = ?, business_type = coalesce(?, business_type), registered_address = ?, city = ?, state = ?, pincode = ?,
                  gstin = ?, gst_registered = ?, pan = ?, account_holder_name = coalesce(?, account_holder_name), bank_name = coalesce(?, bank_name),
                  account_number = coalesce(?, account_number), ifsc = coalesce(?, ifsc), updated_at = now(), updated_by = 'partner-onboarding', version = version + 1
                WHERE id = ?
                """, legalName, type, address, city, state, pincode, gstin, gstin != null, pan, holder, bank, account, ifsc, partnerId);
        String actor = (String) row.get("created_by");
        if (!hasLogin) {
            User user = users.saveAndFlush(User.builder().name((String) row.get("contact_name")).phone(phone)
                    .password(encoder.encode(request.password())).role(UserRole.PARTNER_ADMIN).isAdmin(false).isSuperUser(false)
                    .active(true).termsAccepted(false).mustChangePassword(false).build());
            db.update("""
                    UPDATE users SET default_location_id = (SELECT location_id FROM partner_location
                      WHERE partner_id = ? AND status = 'ACTIVE' ORDER BY id LIMIT 1) WHERE id = ?
                    """, partnerId, user.getId());
            db.update("INSERT INTO partner_user(partner_id, user_id, active, created_at, updated_at, created_by, updated_by) VALUES (?, ?, true, now(), now(), ?, ?)",
                    partnerId, user.getId(), actor, actor);
        }
        if (Boolean.TRUE.equals(row.get("new_commission"))) {
            if (currentCommission(partnerId) != null) throw conflict("commission_changed_ask_for_new_link");
            commissions.createAccepted(partnerId, (BigDecimal) row.get("rate_percent"), CommissionBasis.valueOf((String) row.get("commission_basis")),
                    users.findByPhone(actor).orElseThrow(() -> conflict("ask_for_new_link")), "Accepted online: " + reference(row));
        }
        db.update("""
                UPDATE partner_onboarding SET status = 'COMPLETED', accepted_at = now(), accepted_name = ?, accepted_title = ?, signature = ?, accepted_ip = ?, agreement_pdf = ?,
                  agreement_hash = ?, expires_at = now() + interval '7 days' WHERE id = ?
                """, signer, title, signature, ip, file, OperatorAgreementController.hash(file), row.get("id"));
        sendCopy(new OperatorEmailService.SignedAgreementMail((String) row.get("email"), (String) row.get("contact_name"),
                (String) row.get("display_name"), reference(row) + ".pdf", file));
        return Map.of("completed", true);
    }

    /** Sent only once everything is saved. A failed email never undoes a signed agreement; the PDF stays downloadable. */
    private void sendCopy(OperatorEmailService.SignedAgreementMail mail) {
        Runnable send = () -> {
            try {
                email.sendSignedAgreement(mail);
            } catch (RuntimeException ex) {
                log.warn("Signed partner agreement {} was not emailed: {}", mail.fileName(), ex.getClass().getSimpleName());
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

    private Map<String, Object> byToken(String token) {
        var rows = db.queryForList("""
                SELECT o.*, t.body, t.signer_name, t.signer_title, t.signature AS company_signature, p.display_name, p.legal_name, p.business_type, p.registered_address, p.city, p.state, p.pincode,
                  p.gstin, p.pan, p.account_number
                FROM partner_onboarding o JOIN partner_terms t ON t.id = o.terms_id JOIN partner p ON p.id = o.partner_id
                WHERE o.token_hash = ? AND o.expires_at > now() AND o.status IN ('INVITED', 'COMPLETED')
                """, OperatorOnboardingController.digest(token));
        if (rows.size() != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "invitation_invalid_or_expired");
        return rows.get(0);
    }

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

    static String commissionText(BigDecimal rate, String basis) {
        if (rate == null) return "Commission: none agreed.";
        String of = switch (CommissionBasis.valueOf(basis)) {
            case GROSS_SALES -> "the menu value of completed orders, before discounts";
            case NET_SALES -> "the amount customers paid for completed orders, after removing tax and refunds";
            case ELIGIBLE_SALES -> "the amount customers paid for completed orders, after removing tax and refunds and leaving out pre-orders";
        };
        return "Commission payable to the partner: " + rate.stripTrailingZeros().toPlainString() + "% of " + of + ", at the locations above.";
    }

    private static String reference(Map<String, Object> row) { return "BB-PRT-" + row.get("partner_id") + "-" + row.get("id"); }
    private static String moment(ZonedDateTime at) { return at.format(DateTimeFormatter.ofPattern("d MMMM yyyy, h:mm a", Locale.ENGLISH)) + " IST"; }
    /** Bro & Bro signs when the invitation goes out. Links sent before signatures existed have none to show. */
    private static PartnerAgreementSignatures.Party company(Map<String, Object> row) {
        return new PartnerAgreementSignatures.Party(COMPANY, row.get("signer_name") == null ? "Issued electronically by Bro & Bro" : (String) row.get("signer_name"),
                (String) row.get("signer_title"), (byte[]) row.get("company_signature"),
                moment(((java.sql.Timestamp) row.get("created_at")).toInstant().atZone(BusinessTime.ZONE)));
    }
    private static String hash(String text) { return OperatorAgreementController.hash(text.getBytes(StandardCharsets.UTF_8)); }
    /** Makes sure the wording can be printed before anyone relies on it. */
    private static byte[] printable(String text) { return OperatorAgreementController.pdf(text); }

    private static ResponseEntity<byte[]> pdf(String name, byte[] bytes) {
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + ".pdf\"").header("X-Content-Type-Options", "nosniff").body(bytes);
    }

    /** The last forwarded entry is the one our own proxy added; earlier ones can be made up by the sender. */
    private static String address(HttpServletRequest http) {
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
