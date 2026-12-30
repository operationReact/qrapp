package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.controller.OperatorOnboardingController.Application;
import com.broandbro.qrapp.exception.OtpException;
import com.broandbro.qrapp.exception.WhatsAppDeliveryException;
import com.broandbro.qrapp.service.OperatorEmailService;
import com.broandbro.qrapp.service.WhatsAppOtpService;
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * The agreement a food court operator reads and signs online, from the invitation link. It says that Bro & Bro decides the menu
 * and the selling prices, and that the operator is credited their making cost and the profit they expect. Our own fees are never
 * shown to the operator. Signing needs a code sent to their own number, since others may be copied on the email.
 */
@RestController
@RequestMapping("/api")
public class OperatorOnlineAgreementController {
    private static final String SUPER_ADMIN = "hasRole('SUPER_ADMIN')", FILE = "Bro and Bro operator agreement", TITLE = "Food court operator agreement";
    /** After signing, the link still opens to show where things stand. */
    private static final int OPEN_AFTER_SIGNING_DAYS = 30;
    private static final java.util.Set<String> BUSINESS_TYPES = java.util.Set.of("SOLE_PROPRIETOR", "PARTNERSHIP", "LLP", "PRIVATE_LIMITED", "OTHER");
    private static final Logger log = LoggerFactory.getLogger(OperatorOnlineAgreementController.class);

    private final JdbcTemplate db;
    private final OperatorEmailService email;
    private final WhatsAppOtpService codes;
    private final CompanySignature company;

    public OperatorOnlineAgreementController(JdbcTemplate db, OperatorEmailService email, WhatsAppOtpService codes, CompanySignature company) {
        this.db = db;
        this.email = email;
        this.codes = codes;
        this.company = company;
    }

    public record Terms(String body, boolean confirmed, String signerName, String signerTitle, String signature, boolean useCompanySignature) {}
    public record Token(String token) {}
    public record Details(String token, String legalName, String tradeName, String businessType, String addressLine, String city, String state, String pincode, String gstin, String fssai) {}
    public record Signing(String token, String offerHash, boolean accepted, String acceptedName, String acceptedTitle, String signature, String code,
                          String legalName, String tradeName, String businessType, String businessAddress, String gstin, String fssai,
                          String accountHolder, String bankName, String accountNumber, String confirmAccountNumber, String ifsc) {}

    // ---- The wording --------------------------------------------------------------------------------------

    @GetMapping("/admin/operator-terms")
    @PreAuthorize(SUPER_ADMIN)
    public Map<String, Object> terms() {
        var rows = db.queryForList("SELECT id AS version, body, approved_at AS \"approvedAt\", signer_name AS \"signerName\", signer_title AS \"signerTitle\", signature FROM operator_terms ORDER BY id DESC LIMIT 1");
        var result = new LinkedHashMap<String, Object>(rows.isEmpty() ? Map.of() : rows.get(0));
        result.computeIfPresent("signature", (key, picture) -> PartnerAgreementSignatures.dataUrl((byte[]) picture));
        var signer = company.current();
        var usual = new LinkedHashMap<String, Object>(Map.of("name", signer.name(), "title", signer.title()));
        if (signer.picture() != null) usual.put("signature", PartnerAgreementSignatures.dataUrl(signer.picture()));
        result.put("company", usual); // Who signs unless the admin chooses otherwise.
        result.put("cc", PartnerOnboardingController.list(db.queryForObject("SELECT cc FROM operator_onboarding_settings WHERE id = 1", String.class)));
        return result;
    }

    /** Each save is a new version. Links already sent keep the wording they were sent with. */
    @PostMapping("/admin/operator-terms")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public Map<String, Object> approveTerms(@RequestBody Terms request, Authentication auth) {
        if (!request.confirmed()) throw bad("terms_confirmation_required");
        String body = required(request.body(), 30000).replace("\r\n", "\n");
        var signer = request.useCompanySignature() ? company.current() : null;
        String name = signer != null ? signer.name() : required(request.signerName(), 160), title = required(request.signerTitle(), 120);
        PartnerOnboardingController.printable(body + name + title);
        byte[] picture = signer != null ? signer.picture() : PartnerAgreementSignatures.read(request.signature());
        if (picture == null) throw conflict("company_signature_missing");
        db.update("INSERT INTO operator_terms(body, approved_by, signer_name, signer_title, signature) VALUES (?, ?, ?, ?, ?)", body, auth.getName(), name, title, picture);
        return terms();
    }

    @GetMapping("/admin/operator-onboarding/{id}/signed-agreement")
    @PreAuthorize(SUPER_ADMIN)
    public ResponseEntity<byte[]> signed(@PathVariable long id) {
        var rows = db.queryForList("SELECT pdf FROM operator_signed_agreement WHERE onboarding_id = ? ORDER BY id DESC LIMIT 1", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "agreement_not_found");
        return PartnerOnboardingController.pdf(FILE, (byte[]) rows.get(0).get("pdf"));
    }

    // ---- The operator's own copy, once they can sign in ----------------------------------------------------

    @GetMapping("/admin/my-operator-agreement")
    @PreAuthorize("hasRole('ADMIN')")
    public List<Map<String, Object>> mine(@RequestParam long locationId, Authentication auth) {
        return db.queryForList("""
                SELECT s.id, l.name AS "locationName", a.settlement_cycle AS "settlementCycle", s.signer_name AS "signerName", s.signed_at AS "signedAt"
                FROM operator_onboarding a JOIN locations l ON l.id = a.location_id
                JOIN LATERAL (SELECT * FROM operator_signed_agreement WHERE onboarding_id = a.id ORDER BY id DESC LIMIT 1) s ON true
                JOIN users u ON u.phone = ? AND u.active AND NOT u.must_change_password
                JOIN user_location_access la ON la.user_id = u.id AND la.location_id = a.location_id AND la.role = 'ADMIN' AND la.active
                JOIN food_court_operator_user ou ON ou.user_id = u.id AND ou.operator_id = a.operator_id AND ou.active
                WHERE a.location_id = ? AND a.status = 'ACTIVE'
                  AND a.operator_id = (SELECT r.operator_id FROM location_operating_model_revision r WHERE r.location_id = a.location_id ORDER BY r.id DESC LIMIT 1)
                """, auth.getName(), locationId);
    }

    @GetMapping("/admin/my-operator-agreement/{id}/pdf")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<byte[]> minePdf(@PathVariable long id, @RequestParam long locationId, Authentication auth) {
        if (mine(locationId, auth).stream().noneMatch(row -> number(row, "id") == id)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "agreement_not_found");
        return PartnerOnboardingController.pdf(FILE, db.queryForObject("SELECT pdf FROM operator_signed_agreement WHERE id = ?", byte[].class, id));
    }

    // ---- The operator's private link -----------------------------------------------------------------------

    @PostMapping("/public/operator-onboarding/open")
    @Transactional
    public ResponseEntity<Map<String, Object>> open(@RequestBody Token request) {
        var row = byToken(request.token(), false);
        var result = new LinkedHashMap<String, Object>();
        boolean signed = "SUBMITTED".equals(row.get("status"));
        result.put("signed", signed);
        for (String[] field : new String[][]{{"locationName", "location_name"}, {"businessName", "invited_business"}, {"contactName", "contact_name"}, {"phone", "phone"}, {"email", "email"}}) result.put(field[0], row.get(field[1]));
        if (!signed) {
            db.update("UPDATE operator_onboarding SET opened_at = now() WHERE id = ? AND opened_at IS NULL", row.get("id"));
            result.put("terms", row.get("body"));
            result.put("offerHash", offer(row));
            result.put("settlementCycle", row.get("settlement_cycle"));
            result.put("reviewNote", row.get("review_note"));
            result.put("companySigner", Map.of("name", row.get("company_signer"), "title", row.get("company_title"),
                    "signature", PartnerAgreementSignatures.dataUrl((byte[]) row.get("company_signature")), "signedAt", row.get("offered_at")));
            var details = new LinkedHashMap<String, Object>();
            details.put("legalName", row.get("legal_name") == null ? row.get("invited_business") : row.get("legal_name"));
            details.put("tradeName", row.get("trade_name"));
            details.put("businessType", row.get("business_type"));
            // Given before the address was asked for in parts: the whole of it goes in the first one.
            details.put("addressLine", row.get("address_line") == null ? row.get("business_address") : row.get("address_line"));
            details.put("city", row.get("city"));
            details.put("state", row.get("state"));
            details.put("pincode", row.get("pincode"));
            details.put("gstin", row.get("gstin"));
            details.put("fssai", row.get("fssai"));
            result.put("details", details);
            result.put("waiting", row.get("suggestions_at") != null);
            // Their last suggestions: what they wait for, or what we answered. Nothing when they took them back.
            result.put("suggestions", db.queryForList("""
                    SELECT id, part, heading, old_text AS "oldText", want, why, status, new_text AS "newText", reply FROM operator_suggestion
                    WHERE onboarding_id = ? AND status <> 'WITHDRAWN' AND round = (SELECT max(round) FROM operator_suggestion WHERE onboarding_id = ?) ORDER BY id
                    """, row.get("id"), row.get("id")));
            result.put("bankEnding", bankEnding(row));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    /**
     * The business page. Everything is checked together, so the page can show each thing to correct beside its own field.
     * What is right is kept on the invitation: the link opens with it again on any phone.
     */
    @PostMapping("/public/operator-onboarding/details")
    @Transactional
    public ResponseEntity<Map<String, Object>> details(@RequestBody Details request) {
        var row = byToken(request.token(), true);
        if ("SUBMITTED".equals(row.get("status"))) throw conflict("already_accepted");
        var wrong = new LinkedHashMap<String, String>();
        String name = part(wrong, "legalName", request.legalName(), 200, true), trade = part(wrong, "tradeName", request.tradeName(), 200, false);
        String line = part(wrong, "addressLine", request.addressLine(), 400, true), city = part(wrong, "city", request.city(), 120, true), state = part(wrong, "state", request.state(), 80, true);
        String pin = part(wrong, "pincode", request.pincode(), 6, true), fssai = part(wrong, "fssai", request.fssai(), 14, false), gstin = part(wrong, "gstin", request.gstin(), 15, false);
        if (gstin != null) gstin = gstin.toUpperCase(java.util.Locale.ROOT);
        if (request.businessType() == null || !BUSINESS_TYPES.contains(request.businessType())) wrong.put("businessType", "required");
        if (pin != null && !pin.matches("[1-9][0-9]{5}")) wrong.put("pincode", "invalid");
        if (fssai != null && !fssai.matches("[0-9]{14}")) wrong.put("fssai", "invalid");
        if (gstin != null && !gstin.matches("[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]")) wrong.put("gstin", "invalid");
        if (!wrong.isEmpty()) return ResponseEntity.badRequest().body(Map.of("message", "check_details", "fields", wrong));
        String address = line + ", " + city + ", " + state + " " + pin;
        db.update("UPDATE operator_onboarding SET legal_name = ?, trade_name = ?, business_type = ?, address_line = ?, city = ?, state = ?, pincode = ?, business_address = ?, gstin = ?, fssai = ?, updated_at = now() WHERE id = ?",
                name, trade, request.businessType(), line, city, state, pin, address, gstin, fssai, row.get("id"));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("businessAddress", address));
    }

    /** One field, tidied. Anything wrong with it is noted under its own name. */
    private static String part(Map<String, String> wrong, String field, String value, int max, boolean needed) {
        String text = value == null ? "" : value.trim().replaceAll("\\s+", " ");
        if (text.isEmpty()) { if (needed) wrong.put(field, "required"); return null; }
        if (text.length() > max) { wrong.put(field, "too_long"); return null; }
        try { PartnerOnboardingController.printable(text); } catch (ResponseStatusException ex) { wrong.put(field, "letters"); return null; }
        return text;
    }

    /** The agreement to read before signing, the signed one afterwards. */
    @PostMapping("/public/operator-onboarding/document")
    public ResponseEntity<byte[]> document(@RequestBody Token request) {
        var row = byToken(request.token(), false);
        if ("SUBMITTED".equals(row.get("status"))) return signed(number(row, "id"));
        var facts = new ArrayList<PartnerAgreementPdf.Fact>();
        facts.add(new PartnerAgreementPdf.Fact("Company", PartnerOnboardingController.COMPANY));
        facts.add(new PartnerAgreementPdf.Fact("Operator", (String) row.get("invited_business")));
        offered(row, facts);
        return PartnerOnboardingController.pdf(FILE + " for review", PartnerAgreementPdf.write(TITLE, "For the operator", false, facts, (String) row.get("body"), company(row),
                new PartnerAgreementSignatures.Party((String) row.get("invited_business"), null, null, null, null), List.of()));
    }

    /** Sends the signing code to the number on the invitation, whoever opened the link. */
    @PostMapping("/public/operator-onboarding/code")
    public Map<String, Object> code(@RequestBody Token request) {
        var row = byToken(request.token(), false);
        if ("SUBMITTED".equals(row.get("status"))) throw conflict("already_accepted");
        if (row.get("suggestions_at") != null) throw conflict("suggestions_waiting");
        try {
            codes.requestPartnerSigningOtp((String) row.get("phone"));
        } catch (WhatsAppDeliveryException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "code_not_sent");
        }
        return Map.of("sent", true);
    }

    // A wrong code has to be counted, so it must not undo the count. Nothing is saved before the code is checked.
    @PostMapping("/public/operator-onboarding/sign")
    @Transactional(noRollbackFor = OtpException.class)
    public Map<String, Object> sign(@RequestBody Signing request, HttpServletRequest http) {
        var row = byToken(request.token(), true);
        long id = number(row, "id");
        if ("SUBMITTED".equals(row.get("status"))) throw conflict("already_accepted");
        if (row.get("suggestions_at") != null) throw conflict("suggestions_waiting");
        if (!request.accepted()) throw bad("acceptance_required");
        if (!Objects.equals(request.offerHash(), offer(row))) throw conflict("terms_changed_reload");
        String signer = required(request.acceptedName(), 160), title = required(request.acceptedTitle(), 120);
        byte[] signature = PartnerAgreementSignatures.read(request.signature());
        String code = required(request.code(), 6);
        if (!code.matches("[0-9]{6}")) throw bad("invalid_otp");
        String when = PartnerOnboardingController.moment(ZonedDateTime.now(BusinessTime.ZONE)), ip = PartnerOnboardingController.address(http), phone = (String) row.get("phone");

        // In its own step, so a mistake found here never uses up the code and a wrong code never leaves half an application behind.
        var application = new Application(request.token(), request.legalName(), request.tradeName(), request.businessType(), request.businessAddress(), request.gstin(), request.fssai(), true,
                request.accountHolder(), request.bankName(), request.accountNumber(), request.confirmAccountNumber(), request.ifsc());
        OperatorOnboardingController.check(application, bankEnding(row) != null);
        PartnerOnboardingController.printable(request.legalName() + request.businessAddress() + request.tradeName() + signer + title);
        codes.verifyPartnerSigningOtp(phone, code);
        OperatorOnboardingController.save(db, row, application);

        var saved = db.queryForMap("SELECT a.*, b.bank_name, b.ifsc, right(b.account_number, 4) AS ending FROM operator_onboarding a JOIN operator_onboarding_bank b ON b.onboarding_id = a.id WHERE a.id = ?", id);
        String legalName = (String) saved.get("legal_name"), trade = (String) saved.get("trade_name");
        var facts = new ArrayList<PartnerAgreementPdf.Fact>();
        facts.add(new PartnerAgreementPdf.Fact("Company", PartnerOnboardingController.COMPANY));
        facts.add(new PartnerAgreementPdf.Fact("Address", PartnerOnboardingController.COMPANY_ADDRESS));
        facts.add(new PartnerAgreementPdf.Fact("Operator", trade == null || trade.equalsIgnoreCase(legalName) ? legalName : legalName + " (" + trade + ")"));
        facts.add(new PartnerAgreementPdf.Fact("Address", ((String) saved.get("business_address")).replaceAll("\\s+", " ")));
        if (saved.get("gstin") != null) facts.add(new PartnerAgreementPdf.Fact("GSTIN", (String) saved.get("gstin")));
        if (saved.get("fssai") != null) facts.add(new PartnerAgreementPdf.Fact("FSSAI", (String) saved.get("fssai")));
        facts.add(new PartnerAgreementPdf.Fact("Contact", row.get("contact_name") + ", " + phone + ", " + row.get("email")));
        facts.add(new PartnerAgreementPdf.Fact("Bank account", saved.get("bank_name") + ", ending " + saved.get("ending") + ", " + saved.get("ifsc")));
        offered(row, facts);
        byte[] file = PartnerAgreementPdf.write(TITLE, "For the operator", true, facts, (String) row.get("body"), company(row), new PartnerAgreementSignatures.Party(legalName, signer, title, signature, when),
                record(row.get("offer_text") != null, "The operator signed through the private link sent for " + row.get("email") + (ip == null ? "." : ", from internet address " + ip + "."),
                        "Confirmed with a one-time code sent on WhatsApp to the number ending " + phone.substring(phone.length() - 4) + "."));
        db.update("INSERT INTO operator_signed_agreement(onboarding_id, terms_id, signer_name, signer_title, signature, signed_ip, pdf, pdf_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                id, row.get("terms_id"), signer, title, signature, ip, file, OperatorAgreementController.hash(file));
        db.update("UPDATE operator_onboarding SET invite_expires_at = greatest(invite_expires_at, now() + make_interval(days => ?)) WHERE id = ?", OPEN_AFTER_SIGNING_DAYS, id);
        db.update("INSERT INTO operator_onboarding_audit(onboarding_id, event, actor) VALUES (?, 'SIGNED', 'invite-holder')", id);
        var mail = new OperatorEmailService.OperatorSignedMail((String) row.get("email"), PartnerOnboardingController.list((String) row.get("cc")), (String) row.get("contact_name"), legalName,
                (String) row.get("location_name"), FILE + ".pdf", file, new OperatorEmailService.Look(OperatorArtController.latest(db, id), (String) row.get("company_signer"), (String) row.get("company_title")));
        afterCommit(id, () -> email.sendOperatorSigned(mail));
        return Map.of("signed", true);
    }

    /** Sent only once everything is saved. A failed email never undoes a signature; the PDF stays downloadable. */
    void afterCommit(long id, Runnable mail) {
        Runnable send = () -> {
            try {
                mail.run();
            } catch (RuntimeException ex) {
                log.warn("An email about operator agreement {} was not sent: {}", id, ex.getClass().getSimpleName());
            }
        };
        if (!TransactionSynchronizationManager.isSynchronizationActive()) { send.run(); return; }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() { CompletableFuture.runAsync(send); }
        });
    }

    // ---- Helpers -------------------------------------------------------------------------------------------

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> refused(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", String.valueOf(ex.getReason())));
    }

    @ExceptionHandler(OtpException.class)
    ResponseEntity<Map<String, String>> wrongCode(OtpException ex) {
        return ResponseEntity.badRequest().body(Map.of("message", String.valueOf(ex.getMessage())));
    }

    Map<String, Object> byToken(String token, boolean lock) {
        var rows = db.queryForList("""
                SELECT a.*, l.name AS location_name, coalesce(a.offer_text, t.body) AS body, t.signer_name AS company_signer, t.signer_title AS company_title, t.signature AS company_signature
                FROM operator_onboarding a JOIN locations l ON l.id = a.location_id LEFT JOIN operator_terms t ON t.id = a.terms_id
                WHERE a.invite_hash = ? AND a.invite_expires_at > now() AND a.status IN ('INVITED', 'CHANGES_REQUIRED', 'SUBMITTED')
                """ + (lock ? " FOR UPDATE OF a" : ""), OperatorOnboardingController.digest(token));
        if (rows.size() != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "invitation_invalid_or_expired");
        // Sent before agreements were signed online.
        if (rows.get(0).get("terms_id") == null) throw conflict("ask_for_new_link");
        return rows.get(0);
    }

    private String bankEnding(Map<String, Object> row) {
        return db.queryForList("SELECT right(account_number, 4) FROM operator_onboarding_bank WHERE onboarding_id = ?", String.class, row.get("id")).stream().findFirst().orElse(null);
    }

    /** What the operator read: the same words, food court and payment days, sent at the same moment. */
    static String offer(Map<String, Object> row) {
        return OperatorAgreementController.hash((row.get("location_name") + "\n" + row.get("settlement_cycle") + "\n" + row.get("offered_at") + "\n" + row.get("body")).getBytes(StandardCharsets.UTF_8));
    }

    private static void offered(Map<String, Object> row, List<PartnerAgreementPdf.Fact> facts) {
        facts.add(new PartnerAgreementPdf.Fact("Food court", (String) row.get("location_name")));
        facts.add(new PartnerAgreementPdf.Fact("Payout", "Making cost plus profit, as set out in this agreement"));
        facts.add(new PartnerAgreementPdf.Fact("Payment", switch ((String) row.get("settlement_cycle")) {
            case "DAILY" -> "For each business day, one day after the payment gateway settles";
            case "MONTHLY" -> "Monthly";
            default -> "Weekly";
        }));
    }

    private static PartnerAgreementSignatures.Party company(Map<String, Object> row) {
        return new PartnerAgreementSignatures.Party(PartnerOnboardingController.COMPANY, (String) row.get("company_signer"), (String) row.get("company_title"), (byte[]) row.get("company_signature"),
                PartnerOnboardingController.moment(((java.sql.Timestamp) row.get("offered_at")).toInstant().atZone(BusinessTime.ZONE)));
    }

    private static List<String> record(boolean tailored, String... lines) {
        var record = new ArrayList<>(List.of(lines));
        if (tailored) record.add("The wording includes changes the operator asked for and Bro & Bro agreed to before signing.");
        return record;
    }
    private static long number(Map<String, Object> row, String field) { return ((Number) row.get(field)).longValue(); }
    private static String required(String value, int max) {
        if (value == null || value.isBlank()) throw bad("required_information_missing");
        if (value.trim().length() > max) throw bad("field_too_long");
        return value.trim();
    }
    private static ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason); }
    private static ResponseStatusException conflict(String reason) { return new ResponseStatusException(HttpStatus.CONFLICT, reason); }
}
