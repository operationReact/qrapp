package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.OperatorEmailService;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Changes a food court operator asks for before signing. They send them together, we answer each one, and they sign what was agreed.
 * Agreed wording changes this operator's agreement only.
 */
@RestController
@RequestMapping("/api")
public class OperatorSuggestionController {
    private static final String SUPER_ADMIN = "hasRole('SUPER_ADMIN')";
    /** While an operator waits for our answer their link stays open this long. */
    private static final int WAITING_DAYS = 60, LINK_DAYS = 7, MAX_SUGGESTIONS = 20;
    private static final Pattern HEADING = Pattern.compile("\\d{1,2}\\.\\s+(\\S.{0,90})");

    private final JdbcTemplate db;
    private final OperatorEmailService email;
    private final OperatorOnlineAgreementController agreement;

    public OperatorSuggestionController(JdbcTemplate db, OperatorEmailService email, OperatorOnlineAgreementController agreement) {
        this.db = db;
        this.email = email;
        this.agreement = agreement;
    }

    /** part: which part of the agreement, counted from 0. Null asks for a new point. */
    public record Suggestion(Integer part, String want, String why) {}
    public record Suggestions(String token, String offerHash, List<Suggestion> items) {}
    /** heading: only for a new point we agree to. text: the new wording. reply: why we kept ours. */
    public record Answer(long id, boolean agree, String heading, String text, String reply) {}
    public record Answers(List<Answer> answers, boolean signed) {}

    /** The numbered parts of an agreement, cut exactly as the page cuts them (agreement.js), and any words before the first one. */
    record Part(String title, String text) {}
    record Wording(String intro, List<Part> parts) {
        static Wording of(String body) {
            var intro = new StringBuilder();
            var titles = new ArrayList<String>();
            var texts = new ArrayList<StringBuilder>();
            for (String line : body.replace("\r\n", "\n").split("\n", -1)) {
                String end = line.stripTrailing();
                var heading = HEADING.matcher(end);
                if (heading.matches() && !end.endsWith(".")) { titles.add(heading.group(1)); texts.add(new StringBuilder()); }
                else (texts.isEmpty() ? intro : texts.get(texts.size() - 1)).append(line).append('\n');
            }
            var parts = new ArrayList<Part>();
            for (int i = 0; i < titles.size(); i++) parts.add(new Part(titles.get(i), texts.get(i).toString().strip()));
            return new Wording(intro.toString().strip(), parts);
        }
        String join() {
            var blocks = new ArrayList<String>();
            if (!intro.isEmpty()) blocks.add(intro);
            for (int i = 0; i < parts.size(); i++) blocks.add((i + 1) + ". " + parts.get(i).title() + "\n" + parts.get(i).text());
            return String.join("\n\n", blocks);
        }
    }

    /** Everything the operator wants changed, sent together. Signing waits until we have answered. */
    @PostMapping("/public/operator-onboarding/suggest")
    @Transactional
    public ResponseEntity<Map<String, Object>> suggest(@RequestBody Suggestions request) {
        var row = unsigned(request.token());
        if (!OperatorOnlineAgreementController.offer(row).equals(request.offerHash())) throw conflict("terms_changed_reload");
        if (row.get("suggestions_at") != null) throw conflict("suggestions_already_sent");
        var items = request.items() == null ? List.<Suggestion>of() : request.items();
        if (items.isEmpty() || items.size() > MAX_SUGGESTIONS) throw bad("suggestions_required");
        if (Boolean.TRUE.equals(db.queryForObject("SELECT count(DISTINCT round) >= 5 FROM operator_suggestion WHERE onboarding_id = ? AND created_at > now() - interval '1 hour'", Boolean.class, row.get("id"))))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "too_many_suggestions");
        var parts = Wording.of((String) row.get("body")).parts();
        int round = db.queryForObject("SELECT coalesce(max(round), 0) + 1 FROM operator_suggestion WHERE onboarding_id = ?", Integer.class, row.get("id"));
        var used = new HashSet<Integer>();
        var changes = new ArrayList<OperatorEmailService.Change>();
        for (var item : items) {
            if (item == null || item.part() != null && (item.part() < 0 || item.part() >= parts.size() || !used.add(item.part()))) throw bad("invalid_suggestion");
            var part = item.part() == null ? null : parts.get(item.part());
            String want = text(item.want(), 1000, true), why = text(item.why(), 500, false), name = part == null ? null : (item.part() + 1) + ". " + part.title();
            db.update("INSERT INTO operator_suggestion(onboarding_id, round, part, heading, old_text, want, why) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    row.get("id"), round, item.part(), name, part == null ? null : part.text(), want, why);
            changes.add(new OperatorEmailService.Change(name, want, why, part == null ? null : part.text()));
        }
        db.update("UPDATE operator_onboarding SET suggestions_at = now(), invite_expires_at = now() + make_interval(days => ?), updated_at = now() WHERE id = ?", WAITING_DAYS, row.get("id"));
        audit(row.get("id"), "SUGGESTIONS_SENT", "invite-holder");
        var mail = new OperatorEmailService.SuggestionsMail((String) row.get("invited_business"), (String) row.get("contact_name"), (String) row.get("email"), "the agreement for " + ((String) row.get("location_name")).strip().replaceAll("\\s+", " "), changes,
                "https://broandbro.in/admin/operators?who=i" + row.get("id"));
        agreement.afterCommit(number(row.get("id")), () -> email.sendSuggestions(mail));
        return agreement.open(new OperatorOnlineAgreementController.Token(request.token()));
    }

    /** The operator would rather sign the agreement as it is. */
    @PostMapping("/public/operator-onboarding/withdraw")
    @Transactional
    public ResponseEntity<Map<String, Object>> withdraw(@RequestBody OperatorOnlineAgreementController.Token request) {
        var row = unsigned(request.token());
        if (row.get("suggestions_at") == null) throw conflict("suggestions_answered");
        db.update("UPDATE operator_suggestion SET status = 'WITHDRAWN' WHERE onboarding_id = ? AND status = 'SENT'", row.get("id"));
        db.update("UPDATE operator_onboarding SET suggestions_at = NULL, invite_expires_at = now() + make_interval(days => ?), updated_at = now() WHERE id = ?", LINK_DAYS, row.get("id"));
        audit(row.get("id"), "SUGGESTIONS_WITHDRAWN", "invite-holder");
        return agreement.open(request);
    }

    /** Every suggestion of one operator, waiting and answered. */
    @GetMapping("/admin/operator-onboarding/{id}/suggestions")
    @PreAuthorize(SUPER_ADMIN)
    public List<Map<String, Object>> list(@PathVariable long id) {
        return db.queryForList("""
                SELECT id, round, part, heading, old_text AS "oldText", want, why, status, new_text AS "newText", reply FROM operator_suggestion
                WHERE onboarding_id = ? AND status <> 'WITHDRAWN' ORDER BY round, id
                """, id);
    }

    /** Our answer to every suggestion at once, with a new link. The page then emails it, like every other new link. */
    @PostMapping("/admin/operator-onboarding/{id}/suggestions")
    @PreAuthorize(SUPER_ADMIN)
    @Transactional
    public Map<String, Object> answer(@PathVariable long id, @RequestBody Answers request, Authentication auth) {
        var rows = db.queryForList("""
                SELECT a.id, coalesce(a.offer_text, t.body) AS body FROM operator_onboarding a JOIN operator_terms t ON t.id = a.terms_id
                WHERE a.id = ? AND a.status IN ('INVITED', 'CHANGES_REQUIRED') AND a.suggestions_at IS NOT NULL FOR UPDATE OF a
                """, id);
        if (rows.isEmpty()) throw conflict("nothing_to_answer");
        var asked = db.queryForList("SELECT * FROM operator_suggestion WHERE onboarding_id = ? AND status = 'SENT' ORDER BY id", id);
        var answers = new HashMap<Long, Answer>();
        for (var answer : request.answers() == null ? List.<Answer>of() : request.answers()) if (answer != null) answers.put(answer.id(), answer);
        if (answers.size() != asked.size() || !asked.stream().allMatch(item -> answers.containsKey(number(item.get("id"))))) throw bad("answer_every_suggestion");

        var wording = Wording.of((String) rows.get(0).get("body"));
        var parts = wording.parts();
        boolean changed = false;
        for (var item : asked) {
            var answer = answers.get(number(item.get("id")));
            String heading = (String) item.get("heading"), text = null, reply = null;
            if (answer.agree()) {
                text = text(answer.text(), 8000, true);
                if (item.get("part") != null) {
                    int at = ((Number) item.get("part")).intValue();
                    if (text.equals(parts.get(at).text())) throw bad("wording_not_changed");
                    parts.set(at, new Part(parts.get(at).title(), text));
                } else {
                    String title = text(answer.heading(), 70, true).replaceAll("\\s+", " ").replaceAll("[.\\s]+$", "");
                    if (title.isEmpty()) throw bad("required_information_missing");
                    parts.add(new Part(title, text));
                    heading = parts.size() + ". " + title;
                }
                changed = true;
            } else reply = text(answer.reply(), 1000, true);
            db.update("UPDATE operator_suggestion SET status = ?, heading = ?, new_text = ?, reply = ?, answered_at = now(), answered_by = ? WHERE id = ?",
                    answer.agree() ? "AGREED" : "KEPT", heading, text, reply, auth.getName(), item.get("id"));
        }
        if (changed) {
            if (!request.signed()) throw bad("signature_confirmation_required");
            String offer = wording.join();
            // A line such as "3. Something" inside a part would be read as the start of another one.
            if (!Wording.of(offer).equals(wording)) throw bad("numbered_line_in_wording");
            if (offer.length() > 40000) throw bad("field_too_long");
            PartnerOnboardingController.printable(offer);
            db.update("UPDATE operator_onboarding SET offer_text = ?, offered_at = now() WHERE id = ?", offer, id);
        }
        String token = OperatorOnboardingController.issueToken();
        db.update("""
                UPDATE operator_onboarding SET suggestions_at = NULL, answered_at = now(), opened_at = NULL, invite_hash = ?, invite_expires_at = now() + make_interval(days => ?), updated_at = now() WHERE id = ?
                """, OperatorOnboardingController.digest(token), LINK_DAYS, id);
        audit(id, "SUGGESTIONS_ANSWERED", auth.getName());
        return Map.of("id", id, "token", token);
    }

    // ---- Helpers -------------------------------------------------------------------------------------------

    private Map<String, Object> unsigned(String token) {
        var row = agreement.byToken(token, true);
        if ("SUBMITTED".equals(row.get("status"))) throw conflict("already_accepted");
        return row;
    }
    private void audit(Object id, String event, String actor) { db.update("INSERT INTO operator_onboarding_audit(onboarding_id, event, actor) VALUES (?, ?, ?)", id, event, actor); }
    private static long number(Object value) { return ((Number) value).longValue(); }
    private static String text(String value, int max, boolean needed) {
        String text = value == null ? "" : value.replace("\r\n", "\n").strip();
        if (text.isEmpty()) { if (needed) throw bad("required_information_missing"); return null; }
        if (text.length() > max) throw bad("field_too_long");
        return text;
    }
    private static ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason); }
    private static ResponseStatusException conflict(String reason) { return new ResponseStatusException(HttpStatus.CONFLICT, reason); }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> refused(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", String.valueOf(ex.getReason())));
    }
}
