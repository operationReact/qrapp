package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.OperatorEmailService;
import com.broandbro.qrapp.time.BusinessTime;
import java.sql.Timestamp;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** A gentle nudge on day 3 and day 6 for partners who haven't signed. The first link keeps working. */
@Component
public class PartnerOnboardingReminders {
    private static final Logger log = LoggerFactory.getLogger(PartnerOnboardingReminders.class);
    private final JdbcTemplate db;
    private final OperatorEmailService email;

    public PartnerOnboardingReminders(JdbcTemplate db, OperatorEmailService email) {
        this.db = db;
        this.email = email;
    }

    @Scheduled(cron = "0 12 10 * * *", zone = "Asia/Kolkata")
    public void send() {
        var rows = db.queryForList("""
                SELECT o.id, o.partner_id, t.signer_name, t.signer_title, o.email, o.cc, o.contact_name, o.locations, o.expires_at, p.display_name,
                  CASE WHEN coalesce(o.answered_at, o.created_at) <= now() - interval '6 days' THEN 2 ELSE 1 END AS due
                FROM partner_onboarding o JOIN partner p ON p.id = o.partner_id JOIN partner_terms t ON t.id = o.terms_id
                WHERE o.status = 'INVITED' AND o.email_state = 'SENT' AND p.status = 'ACTIVE' AND o.expires_at > now() + interval '6 hours'
                  AND o.suggestions_at IS NULL AND coalesce(o.answered_at, o.created_at) <= now() - interval '3 days'
                  AND o.reminders_sent < CASE WHEN coalesce(o.answered_at, o.created_at) <= now() - interval '6 days' THEN 2 ELSE 1 END
                """);
        for (var row : rows) {
            String token = OperatorOnboardingController.issueToken();
            // Claimed first: a reminder is better missed than sent twice.
            if (db.update("UPDATE partner_onboarding SET reminders_sent = ?, reminder_token_hash = ? WHERE id = ? AND status = 'INVITED' AND suggestions_at IS NULL AND reminders_sent < ?",
                    row.get("due"), OperatorOnboardingController.digest(token), row.get("id"), row.get("due")) != 1) continue;
            String cc = (String) row.get("cc");
            String until = ((Timestamp) row.get("expires_at")).toInstant().atZone(BusinessTime.ZONE).format(DateTimeFormatter.ofPattern("d MMMM", Locale.ENGLISH));
            try {
                email.sendPartnerInvitation(new OperatorEmailService.PartnerMail((String) row.get("email"), cc.isBlank() ? List.of() : List.of(cc.split("\n")),
                        (String) row.get("contact_name"), (String) row.get("display_name"), List.of(((String) row.get("locations")).split("\n")),
                        PartnerOnboardingController.LINK + token, until, true, PartnerOnboardingController.look(db, ((Number) row.get("partner_id")).longValue(), row.get("signer_name"), row.get("signer_title"))));
            } catch (RuntimeException ex) {
                log.warn("Partner reminder for invitation {} was not emailed: {}", row.get("id"), ex.getClass().getSimpleName());
            }
        }
    }
}
