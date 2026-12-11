package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Objects;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.otp.PhoneNumberNormalizer;
import com.broandbro.qrapp.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import com.broandbro.qrapp.whatsapp.WhatsAppCloudApiClient;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class OperatorOnboardingController {
    private final JdbcTemplate db;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final WhatsAppCloudApiClient whatsapp;
    private static final SecureRandom RANDOM=new SecureRandom();
    private static final Set<String> PENDING=Set.of("INVITED","SUBMITTED","CHANGES_REQUIRED","APPROVED");
    public OperatorOnboardingController(JdbcTemplate db,UserRepository users,PasswordEncoder encoder,WhatsAppCloudApiClient whatsapp){
        this.db=db;this.users=users;this.encoder=encoder;this.whatsapp=whatsapp;
    }
    public record Invitation(Long locationId,String businessName,String contactName,String email,String phone,Integer validityDays){}
    public record Token(String token){}
    public record VerifyOtp(String token,String code){}
    public record Application(String token,String legalName,String tradeName,String businessType,String businessAddress,String gstin,String fssai,boolean declaration){}
    public record Review(String note){}
    public record Approval(BigDecimal platformCommission,BigDecimal spaceCommission,String settlementCycle,String agreementReference,boolean verified){}
    public record Activation(String token,String password,boolean accepted){}
    static String issueToken(){byte[] bytes=new byte[32];RANDOM.nextBytes(bytes);return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);}
    static String digest(String token){
        if(token==null||!token.matches("[A-Za-z0-9_-]{43}"))throw invalidLink();
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII)));}
        catch(java.security.NoSuchAlgorithmException ex){throw new IllegalStateException(ex);}
    }
    private static ResponseStatusException invalidLink(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"invitation_invalid_or_expired");}
    private static ResponseStatusException bad(String reason){return new ResponseStatusException(HttpStatus.BAD_REQUEST,reason);}
    private static ResponseStatusException conflict(String reason){return new ResponseStatusException(HttpStatus.CONFLICT,reason);}
    private static String required(String value,int max){String v=optional(value,max);if(v==null)throw bad("required_information_missing");return v;}
    private static String optional(String value,int max){if(value==null||value.isBlank())return null;String v=value.trim();if(v.length()>max)throw bad("field_too_long");return v;}
    private static long number(Map<String,Object> row,String field){return ((Number)row.get(field)).longValue();}
    private void audit(long id,String event,String actor){db.update("INSERT INTO operator_onboarding_audit(onboarding_id,event,actor) VALUES (?,?,?)",id,event,actor);}
    private void assertPhoneAvailable(String phone){
        if(users.findByPhone(phone).isPresent()||users.findByPhone(phone.substring(3)).isPresent())throw conflict("phone_already_registered_contact_super_admin");
    }
    private Long lockLocation(long id){
        var rows=db.queryForList("SELECT id FROM locations WHERE id=? AND is_active=true FOR UPDATE",id);
        if(rows.isEmpty())throw conflict("food_court_inactive_or_missing");
        return db.queryForObject("SELECT max(id) FROM location_operating_model_revision WHERE location_id=?",Long.class,id);
    }
    private void checkUnassigned(Long revision){
        if(revision!=null&&Boolean.TRUE.equals(db.queryForObject("SELECT operating_model='OPERATOR_MANAGED' FROM location_operating_model_revision WHERE id=?",Boolean.class,revision)))
            throw conflict("food_court_already_has_operator");
    }
    private Map<String,Object> lockAdmin(long id){
        var rows=db.queryForList("SELECT * FROM operator_onboarding WHERE id=? FOR UPDATE",id);
        if(rows.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND,"application_not_found");
        return rows.get(0);
    }
    private Map<String,Object> byToken(String token,boolean activation,boolean lock){
        String where=activation?"activation_hash=? AND activation_expires_at>now() AND status='APPROVED'":"invite_hash=? AND invite_expires_at>now() AND status IN ('INVITED','CHANGES_REQUIRED')";
        var rows=db.queryForList("SELECT * FROM operator_onboarding WHERE "+where+(lock?" FOR UPDATE":""),digest(token));
        if(rows.size()!=1)throw invalidLink();
        return rows.get(0);
    }
    @GetMapping("/admin/operator-onboarding")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public List<Map<String,Object>> list(){
        return db.queryForList("""
            SELECT a.id,a.location_id AS "locationId",l.name AS "locationName",a.invited_business AS "businessName",
              a.contact_name AS "contactName",a.email,a.phone,a.status,a.invite_expires_at AS "inviteExpiresAt",
              a.activation_expires_at AS "activationExpiresAt",a.legal_name AS "legalName",a.trade_name AS "tradeName",
              a.business_type AS "businessType",a.business_address AS "businessAddress",a.gstin,a.fssai,a.review_note AS "reviewNote",
              a.platform_commission AS "platformCommission",a.space_commission AS "spaceCommission",a.settlement_cycle AS "settlementCycle",
              a.agreement_reference AS "agreementReference",a.operator_id AS "operatorId",a.created_at AS "createdAt",
              a.approved_at AS "approvedAt",a.activated_at AS "activatedAt",a.phone_verified_at AS "phoneVerifiedAt",
              mail.event AS "emailStatus",mail.created_at AS "emailAttemptAt"
            FROM operator_onboarding a JOIN locations l ON l.id=a.location_id
            LEFT JOIN LATERAL (SELECT event,created_at FROM operator_onboarding_audit WHERE onboarding_id=a.id AND event LIKE 'EMAIL_%' ORDER BY id DESC LIMIT 1) mail ON true
            ORDER BY a.id DESC LIMIT 200
            """);
    }
    @PostMapping("/admin/operator-onboarding")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> invite(@RequestBody Invitation request,Authentication auth){
        if(request.locationId()==null)throw bad("food_court_required");
        int days=request.validityDays()==null?7:request.validityDays();
        if(!Set.of(1,3,7).contains(days))throw bad("invalid_invitation_validity");
        String email=required(request.email(),254);
        if(!email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")||email.contains("\r")||email.contains("\n"))throw bad("invalid_email");
        String phone;
        try{phone=PhoneNumberNormalizer.normalize(request.phone());}catch(RuntimeException e){throw bad("invalid_phone");}
        assertPhoneAvailable(phone);
        Long revision=lockLocation(request.locationId());checkUnassigned(revision);
        if(db.queryForObject("SELECT count(*) FROM operator_onboarding WHERE location_id=? AND status IN ('INVITED','SUBMITTED','CHANGES_REQUIRED','APPROVED')",Integer.class,request.locationId())>0)
            throw conflict("existing_onboarding_revoke_or_reissue");
        String token=issueToken();
        Long id=db.queryForObject("""
            INSERT INTO operator_onboarding(location_id,expected_revision_id,invited_business,contact_name,email,phone,status,invite_hash,invite_expires_at,created_by)
            VALUES (?,?,?,?,?,?,'INVITED',?,now()+make_interval(days => ?),?) RETURNING id
            """,Long.class,request.locationId(),revision,required(request.businessName(),200),required(request.contactName(),160),email,phone,digest(token),days,auth.getName());
        audit(id,"INVITED",auth.getName());return Map.of("id",id,"token",token);
    }
    @PostMapping("/admin/operator-onboarding/{id}/reissue")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> reissue(@PathVariable long id,Authentication auth){
        var a=lockAdmin(id);String status=(String)a.get("status");
        String token=issueToken();boolean activation="APPROVED".equals(status);
        if(activation)db.update("UPDATE operator_onboarding SET activation_hash=?,activation_expires_at=now()+interval '7 days',updated_at=now() WHERE id=?",digest(token),id);
        else if(Set.of("INVITED","CHANGES_REQUIRED").contains(status))db.update("UPDATE operator_onboarding SET invite_hash=?,invite_expires_at=now()+interval '7 days',phone_verified_at=NULL,verified_invite_hash=NULL,updated_at=now() WHERE id=?",digest(token),id);
        else throw conflict("link_not_reissuable");
        audit(id,"LINK_REISSUED",auth.getName());return Map.of("id",id,"token",token,"activation",activation);
    }
    @PostMapping("/admin/operator-onboarding/{id}/revoke")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> revoke(@PathVariable long id,Authentication auth){
        var a=lockAdmin(id);if(!PENDING.contains(a.get("status")))throw conflict("application_not_revocable");
        db.update("UPDATE operator_onboarding SET status='REVOKED',invite_hash=NULL,activation_hash=NULL,updated_at=now() WHERE id=?",id);
        audit(id,"REVOKED",auth.getName());return Map.of("status","REVOKED");
    }
    @PostMapping("/admin/operator-onboarding/{id}/request-changes")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> changes(@PathVariable long id,@RequestBody Review request,Authentication auth){
        var a=lockAdmin(id);if(!"SUBMITTED".equals(a.get("status")))throw conflict("application_not_submitted");
        String token=issueToken();
        db.update("UPDATE operator_onboarding SET status='CHANGES_REQUIRED',review_note=?,invite_hash=?,invite_expires_at=now()+interval '7 days',phone_verified_at=NULL,verified_invite_hash=NULL,updated_at=now() WHERE id=?",required(request.note(),1000),digest(token),id);
        audit(id,"CHANGES_REQUIRED",auth.getName());return Map.of("id",id,"token",token);
    }
    @PostMapping("/admin/operator-onboarding/{id}/approve")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> approve(@PathVariable long id,@RequestBody Approval request,Authentication auth){
        var a=lockAdmin(id);if(!"SUBMITTED".equals(a.get("status")))throw conflict("application_not_submitted");
        if(!request.verified())throw bad("verify_business_and_agreement");
        if(a.get("phone_verified_at")==null)throw conflict("mobile_verification_required_request_changes");
        // Validate rates using the operating model's existing policy.
        OperatingModelController.validate(new OperatingModelController.ModelRequest("OPERATOR_MANAGED",1L,request.platformCommission(),request.spaceCommission(),request.settlementCycle(),null));
        assertPhoneAvailable((String)a.get("phone"));
        Long current=lockLocation(number(a,"location_id"));
        if(!Objects.equals(current,a.get("expected_revision_id")))throw conflict("location_configuration_changed_reissue");
        checkUnassigned(current);
        String token=issueToken();
        db.update("""
            UPDATE operator_onboarding SET status='APPROVED',invite_hash=NULL,activation_hash=?,activation_expires_at=now()+interval '7 days',
              platform_commission=?,space_commission=?,settlement_cycle=?,agreement_reference=?,approved_at=now(),approved_by=?,updated_at=now()
            WHERE id=?
            """,digest(token),request.platformCommission(),request.spaceCommission(),request.settlementCycle(),required(request.agreementReference(),200),auth.getName(),id);
        audit(id,"APPROVED",auth.getName());return Map.of("id",id,"token",token,"activation",true);
    }
    @PostMapping("/public/operator-onboarding/application")
    public Map<String,Object> application(@RequestBody Token request){
        var a=byToken(request.token(),false,false);
        // Only this bearer-link holder can view the application. No token is returned.
        var result=new java.util.LinkedHashMap<String,Object>();
        result.put("locationName",db.queryForObject("SELECT name FROM locations WHERE id=?",String.class,number(a,"location_id")));
        for(String field:List.of("invited_business","contact_name","email","phone","legal_name","trade_name","business_type","business_address","gstin","fssai","review_note"))result.put(field,a.get(field));
        result.put("phoneVerified",a.get("phone_verified_at")!=null&&Objects.equals(a.get("verified_invite_hash"),digest(request.token())));
        return result;
    }
    @PostMapping("/public/operator-onboarding/request-otp")
    @Transactional
    public ResponseEntity<Map<String,Object>> requestOtp(@RequestBody Token request){
        var a=byToken(request.token(),false,true);long id=number(a,"id");
        String phone=(String)a.get("phone"),hash=digest(request.token());
        if(a.get("phone_verified_at")!=null&&Objects.equals(a.get("verified_invite_hash"),hash))
            return ResponseEntity.ok(Map.of("verified",true));
        // Serialize the per-phone quota even if separate locations invite the same person.
        db.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,181))",phone);
        if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_onboarding_otp WHERE phone=? AND created_at>now()-interval '60 seconds')",Boolean.class,phone))
           ||db.queryForObject("SELECT count(*) FROM operator_onboarding_otp WHERE phone=? AND created_at>now()-interval '1 hour'",Integer.class,phone)>=5)
            return ResponseEntity.status(429).body(Map.of("message","Please wait before requesting another code."));
        db.update("UPDATE operator_onboarding_otp SET state='EXPIRED' WHERE onboarding_id=? AND state='ACTIVE'",id);
        String code=String.format(java.util.Locale.ROOT,"%06d",RANDOM.nextInt(1_000_000));
        Long otpId=db.queryForObject("INSERT INTO operator_onboarding_otp(onboarding_id,phone,invite_hash,otp_hash,expires_at,state) VALUES (?,?,?,?,now()+interval '5 minutes','ACTIVE') RETURNING id",Long.class,id,phone,hash,encoder.encode(code));
        try{whatsapp.sendAuthenticationCode(phone,code);}
        catch(RuntimeException ex){
            db.update("UPDATE operator_onboarding_otp SET state='FAILED' WHERE id=?",otpId);
            return ResponseEntity.status(503).body(Map.of("message","WhatsApp verification is unavailable. Please retry later."));
        }
        audit(id,"MOBILE_OTP_SENT","invite-holder");
        return ResponseEntity.ok(Map.of("verified",false,"sent",true));
    }
    @PostMapping("/public/operator-onboarding/verify-otp")
    @Transactional
    public ResponseEntity<Map<String,Object>> verifyOtp(@RequestBody VerifyOtp request){
        var a=byToken(request.token(),false,true);long id=number(a,"id");String hash=digest(request.token());
        if(a.get("phone_verified_at")!=null&&Objects.equals(a.get("verified_invite_hash"),hash))return ResponseEntity.ok(Map.of("verified",true));
        var rows=db.queryForList("SELECT * FROM operator_onboarding_otp WHERE onboarding_id=? AND invite_hash=? AND state='ACTIVE' AND expires_at>now() AND attempts<5 FOR UPDATE",id,hash);
        if(rows.size()!=1)return ResponseEntity.badRequest().body(Map.of("message","Code expired or unavailable. Request a new code."));
        var otp=rows.get(0);long otpId=number(otp,"id");
        if(request.code()==null||!request.code().matches("[0-9]{6}")||!encoder.matches(request.code(),(String)otp.get("otp_hash"))){
            db.update("UPDATE operator_onboarding_otp SET attempts=attempts+1,state=CASE WHEN attempts+1>=5 THEN 'EXPIRED' ELSE state END WHERE id=?",otpId);
            return ResponseEntity.badRequest().body(Map.of("message","Invalid verification code."));
        }
        db.update("UPDATE operator_onboarding_otp SET state='USED' WHERE id=?",otpId);
        db.update("UPDATE operator_onboarding SET phone_verified_at=now(),verified_invite_hash=? WHERE id=?",hash,id);
        audit(id,"MOBILE_VERIFIED","invite-holder");
        return ResponseEntity.ok(Map.of("verified",true));
    }
    @PostMapping("/public/operator-onboarding/submit")
    @Transactional
    public Map<String,Object> submit(@RequestBody Application request){
        var a=byToken(request.token(),false,true);
        if(a.get("phone_verified_at")==null||!Objects.equals(a.get("verified_invite_hash"),digest(request.token())))throw bad("mobile_verification_required");
        if(!request.declaration())throw bad("declaration_required");
        if(request.businessType()==null||!Set.of("SOLE_PROPRIETOR","PARTNERSHIP","LLP","PRIVATE_LIMITED","OTHER").contains(request.businessType()))throw bad("business_type_required");
        String gst=optional(request.gstin(),15),fssai=optional(request.fssai(),14);
        if(gst!=null&&!gst.toUpperCase(java.util.Locale.ROOT).matches("[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]"))throw bad("invalid_gstin");
        if(fssai!=null&&!fssai.matches("[0-9]{14}"))throw bad("invalid_fssai");
        long id=number(a,"id");
        db.update("""
            UPDATE operator_onboarding SET legal_name=?,trade_name=?,business_type=?,business_address=?,gstin=?,fssai=?,
              declaration_at=now(),status='SUBMITTED',invite_hash=NULL,updated_at=now() WHERE id=?
            """,required(request.legalName(),200),optional(request.tradeName(),200),request.businessType(),required(request.businessAddress(),1000),gst==null?null:gst.toUpperCase(java.util.Locale.ROOT),fssai,id);
        audit(id,"SUBMITTED","invite-holder");return Map.of("status","SUBMITTED");
    }
    @PostMapping("/public/operator-onboarding/activation")
    public Map<String,Object> activation(@RequestBody Token request){
        var a=byToken(request.token(),true,false);
        return Map.of("legalName",a.get("legal_name"),"phone",a.get("phone"),"locationName",db.queryForObject("SELECT name FROM locations WHERE id=?",String.class,number(a,"location_id")),
            "platformCommission",a.get("platform_commission"),"spaceCommission",a.get("space_commission"),"settlementCycle",a.get("settlement_cycle"),"agreementReference",a.get("agreement_reference"));
    }
    @PostMapping("/public/operator-onboarding/activate")
    @Transactional
    public Map<String,Object> activate(@RequestBody Activation request){
        var a=byToken(request.token(),true,true);
        if(!request.accepted())throw bad("agreement_acceptance_required");
        if(request.password()==null||request.password().length()<12||request.password().getBytes(StandardCharsets.UTF_8).length>72)throw bad("password_min_12_max_72_bytes");
        long id=number(a,"id"),location=number(a,"location_id");
        Long current=lockLocation(location);
        if(!Objects.equals(current,a.get("expected_revision_id")))throw conflict("location_configuration_changed_contact_super_admin");
        checkUnassigned(current);
        String phone=(String)a.get("phone");assertPhoneAvailable(phone);
        if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM food_court_operator WHERE lower(trim(legal_name))=lower(trim(?)))",Boolean.class,a.get("legal_name"))))
            throw conflict("operator_already_registered_contact_super_admin");
        Long operator=db.queryForObject("INSERT INTO food_court_operator(legal_name,contact_name,contact_phone,created_by) VALUES (?,?,?,?) RETURNING id",Long.class,a.get("legal_name"),a.get("contact_name"),phone,a.get("approved_by"));
        User u=users.saveAndFlush(User.builder().name((String)a.get("contact_name")).phone(phone).password(encoder.encode(request.password())).role(UserRole.OPERATOR_ADMIN).isAdmin(false).isSuperUser(false).active(true).termsAccepted(false).mustChangePassword(false).build());
        db.update("INSERT INTO food_court_operator_user(user_id,operator_id,created_by) VALUES (?,?,?)",u.getId(),operator,a.get("approved_by"));
        db.update("""
            INSERT INTO location_operating_model_revision(location_id,operating_model,operator_id,platform_commission,space_commission,settlement_cycle,created_by)
            VALUES (?,'OPERATOR_MANAGED',?,?,?,?,?)
            """,location,operator,a.get("platform_commission"),a.get("space_commission"),a.get("settlement_cycle"),a.get("approved_by"));
        db.update("UPDATE operator_onboarding SET status='ACTIVE',operator_id=?,user_id=?,activated_at=now(),activation_hash=NULL,updated_at=now() WHERE id=?",operator,u.getId(),id);
        audit(id,"ACTIVATED","activation-link-holder");return Map.of("status","ACTIVE");
    }
}
