package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.OperatorEmailService;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import software.amazon.awssdk.services.sesv2.model.SesV2Exception;

@RestController
@RequestMapping("/api/admin/operator-onboarding")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class OperatorEmailController {
    private final JdbcTemplate db;
    private final OperatorEmailService email;
    public OperatorEmailController(JdbcTemplate db,OperatorEmailService email){this.db=db;this.email=email;}
    /** reply: the link carries our answer to what they suggested. */
    public record SendRequest(String token,boolean reply){}
    @PostMapping("/{id}/email")
    @Transactional
    public ResponseEntity<Map<String,Object>> send(@PathVariable long id,@RequestBody SendRequest request,Authentication auth){
        if(!email.enabled())return ResponseEntity.status(503).body(Map.of("message","Email service is disabled in this environment."));
        String digest=OperatorOnboardingController.digest(request.token());
        // Serialize sends against reissue, revoke, submit and activation.
        var rows=db.queryForList("""
            SELECT a.email,a.contact_name,l.name AS location_name,a.status,a.cc,a.review_note,a.invited_business,t.signer_name,t.signer_title,
              CASE WHEN a.status='APPROVED' THEN a.activation_expires_at ELSE a.invite_expires_at END AS until
            FROM operator_onboarding a JOIN locations l ON l.id=a.location_id LEFT JOIN operator_terms t ON t.id=a.terms_id
            WHERE a.id=? AND (
              (a.status IN ('INVITED','CHANGES_REQUIRED') AND a.invite_hash=? AND a.invite_expires_at>now())
              OR (a.status='APPROVED' AND a.activation_hash=? AND a.activation_expires_at>now())
            ) FOR UPDATE OF a
            """,id,digest,digest);
        if(rows.size()!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Link expired, revoked or replaced. Reissue the link before emailing.");
        if(Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM operator_onboarding_audit WHERE onboarding_id=? AND event='EMAIL_ATTEMPTED'
              AND created_at>now()-interval '60 seconds')
            """,Boolean.class,id)))return ResponseEntity.status(429).body(Map.of("message","An email was attempted recently. Wait a minute before retrying."));
        var a=rows.get(0);
        boolean activation="APPROVED".equals(a.get("status"));
        String link="https://broandbro.in/operator-onboarding#mode="+(activation?"activate":"apply")+"&token="+request.token();
        audit(id,"EMAIL_ATTEMPTED",auth.getName());
        try {
            if(request.reply()&&!activation)sendReply(id,a,link);
            else email.send(new OperatorEmailService.InvitationMail((String)a.get("email"),(String)a.get("location_name"),(String)a.get("contact_name"),link,activation,
                activation?java.util.List.of():PartnerOnboardingController.list((String)a.get("cc")),(String)a.get("invited_business"),
                PartnerOnboardingController.day(((java.sql.Timestamp)a.get("until")).toInstant().atZone(com.broandbro.qrapp.time.BusinessTime.ZONE)),
                "CHANGES_REQUIRED".equals(a.get("status"))?(String)a.get("review_note"):null,
                new OperatorEmailService.Look(OperatorArtController.latest(db,id),(String)a.get("signer_name"),(String)a.get("signer_title"))));
        } catch(OperatorEmailService.NotConfigured ex){
            audit(id,"EMAIL_REJECTED",auth.getName());
            return ResponseEntity.status(503).body(Map.of("message","Email provider is not configured. Contact Super Admin to finish email setup, or copy the link."));
        } catch(SesV2Exception | OperatorEmailService.ProviderRejected ex){
            audit(id,"EMAIL_REJECTED",auth.getName());
            return ResponseEntity.status(503).body(Map.of("message","Email provider rejected the send. Check provider domain verification, API key and sending quota, or copy the link."));
        } catch(RuntimeException ex){
            audit(id,"EMAIL_UNCONFIRMED",auth.getName());
            return ResponseEntity.status(503).body(Map.of("message","Email acceptance could not be confirmed. Check before retrying to avoid a duplicate."));
        }
        audit(id,"EMAIL_ACCEPTED",auth.getName());
        return ResponseEntity.ok(Map.of("status","ACCEPTED","provider",email.provider(),"message","Email accepted by the email provider. Inbox delivery is not yet confirmed."));
    }
    private void sendReply(long id,Map<String,Object> a,String link){
        var counts=db.queryForMap("""
            SELECT count(*) FILTER(WHERE status='AGREED') AS agreed,count(*) FILTER(WHERE status='KEPT') AS kept FROM operator_suggestion
            WHERE onboarding_id=? AND round=(SELECT max(round) FROM operator_suggestion WHERE onboarding_id=? AND status IN ('AGREED','KEPT'))
            """,id,id);
        String pictures=OperatorArtController.latest(db,id);
        email.sendAnswer(new OperatorEmailService.AnswerMail((String)a.get("email"),PartnerOnboardingController.list((String)a.get("cc")),(String)a.get("contact_name"),(String)a.get("invited_business"),link,
            PartnerOnboardingController.day(((java.sql.Timestamp)a.get("until")).toInstant().atZone(com.broandbro.qrapp.time.BusinessTime.ZONE)),((Number)counts.get("agreed")).intValue(),((Number)counts.get("kept")).intValue(),
            new OperatorEmailService.Look(pictures==null?OperatorEmailService.OPERATOR_PICTURES:pictures,(String)a.get("signer_name"),(String)a.get("signer_title"))));
    }
    private void audit(long id,String event,String actor){
        db.update("INSERT INTO operator_onboarding_audit(onboarding_id,event,actor) VALUES (?,?,?)",id,event,actor);
    }
}
