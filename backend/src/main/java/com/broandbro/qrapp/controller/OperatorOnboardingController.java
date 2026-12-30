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
    private static final SecureRandom RANDOM=new SecureRandom();
    private static final Set<String> PENDING=Set.of("INVITED","SUBMITTED","CHANGES_REQUIRED","APPROVED");
    public OperatorOnboardingController(JdbcTemplate db,UserRepository users,PasswordEncoder encoder){
        this.db=db;this.users=users;this.encoder=encoder;
    }
    /** cc: people copied on the invitation and the signed agreement. No percentage is agreed with an operator: they give a cost and a profit for each item, and we decide the price. */
    static final BigDecimal PLATFORM_FEE=new BigDecimal("7"),REVENUE_SHARE=new BigDecimal("10"); // Placeholders until they start, when the margin of that day applies.
    public record Invitation(Long locationId,String businessName,String contactName,String email,String phone,Integer validityDays,
        List<String> cc,Boolean rememberCc,String settlementCycle){}
    public record Token(String token){}
    public record Application(String token,String legalName,String tradeName,String businessType,String businessAddress,String gstin,String fssai,boolean declaration,String accountHolder,String bankName,String accountNumber,String confirmAccountNumber,String ifsc){
        public Application(String token,String legalName,String tradeName,String businessType,String businessAddress,String gstin,String fssai,boolean declaration){this(token,legalName,tradeName,businessType,businessAddress,gstin,fssai,declaration,null,null,null,null,null);}
    }
    public record BankDetails(String accountHolder,String bankName,String accountNumber,String confirmAccountNumber,String ifsc){}
    public record BankVerification(String reference){}
    public record Review(String note){}
    public record Approval(BigDecimal platformCommission,BigDecimal spaceCommission,String settlementCycle,String agreementReference,boolean verified){}
    public record Activation(String token,String password,boolean accepted,String agreementHash){
        public Activation(String token,String password,boolean accepted){this(token,password,accepted,null);}
    }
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
    /** Without this the app-wide handler would turn every refusal into a server error. */
    @ExceptionHandler(ResponseStatusException.class)
    org.springframework.http.ResponseEntity<Map<String,String>> refused(ResponseStatusException ex){
        return org.springframework.http.ResponseEntity.status(ex.getStatusCode()).body(Map.of("message",String.valueOf(ex.getReason())));
    }
    private long latestTerms(){
        var rows=db.queryForList("SELECT id FROM operator_terms ORDER BY id DESC LIMIT 1",Long.class);
        if(rows.isEmpty())throw conflict("operator_terms_required");
        return rows.get(0);
    }
    private static String email(String value){
        String email=required(value,254);
        if(!email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"))throw bad("invalid_email");
        return email;
    }
    private static String phone(String value){
        try{return PhoneNumberNormalizer.normalize(value);}catch(RuntimeException e){throw bad("invalid_phone");}
    }
    private static int days(Invitation request){
        int days=request.validityDays()==null?7:request.validityDays();
        if(!Set.of(1,3,7).contains(days))throw bad("invalid_invitation_validity");
        return days;
    }
    private static void cycle(Invitation request){
        OperatingModelController.validate(new OperatingModelController.ModelRequest("OPERATOR_MANAGED",1L,PLATFORM_FEE,REVENUE_SHARE,request.settlementCycle(),null));
    }
    private void remember(Invitation request,List<String> cc){
        if(Boolean.TRUE.equals(request.rememberCc()))db.update("UPDATE operator_onboarding_settings SET cc=? WHERE id=1",String.join("\n",cc));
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
              a.agreement_reference AS "agreementReference",a.agreement_required AS "agreementRequired",g.id AS "currentAgreementId",g.state AS "currentAgreementState",g.platform_commission AS "agreementPlatformCommission",g.space_commission AS "agreementSpaceCommission",g.settlement_cycle AS "agreementSettlementCycle",a.operator_id AS "operatorId",a.created_at AS "createdAt",
              a.approved_at AS "approvedAt",a.activated_at AS "activatedAt",
              a.terms_id IS NOT NULL AS online,a.opened_at AS "openedAt",a.suggestions_at AS "suggestionsAt",a.answered_at AS "answeredAt",a.offer_text IS NOT NULL AS tailored,a.cc,sa.signer_name AS "signerName",sa.signer_title AS "signerTitle",sa.signed_at AS "signedAt",
              mail.event AS "emailStatus",mail.created_at AS "emailAttemptAt",
              b.account_holder AS "accountHolder",b.bank_name AS "bankName",right(b.account_number,4) AS "bankLast4",b.ifsc,b.verified_at AS "bankVerifiedAt"
            FROM operator_onboarding a JOIN locations l ON l.id=a.location_id
            LEFT JOIN operator_onboarding_bank b ON b.onboarding_id=a.id
            LEFT JOIN operator_agreement g ON g.onboarding_id=a.id AND g.state IN ('ISSUED','EXECUTION_RECORDED')
            LEFT JOIN LATERAL (SELECT signer_name,signer_title,signed_at FROM operator_signed_agreement WHERE onboarding_id=a.id ORDER BY id DESC LIMIT 1) sa ON true
            LEFT JOIN LATERAL (SELECT event,created_at FROM operator_onboarding_audit WHERE onboarding_id=a.id AND event LIKE 'EMAIL_%' ORDER BY id DESC LIMIT 1) mail ON true
            ORDER BY a.id DESC LIMIT 200
            """);
    }
    @PostMapping("/admin/operator-onboarding")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> invite(@RequestBody Invitation request,Authentication auth){
        if(request.locationId()==null)throw bad("food_court_required");
        int days=days(request);
        String email=email(request.email()),phone=phone(request.phone());
        cycle(request);
        List<String> cc=PartnerOnboardingController.copies(request.cc(),email);
        long terms=latestTerms();
        assertPhoneAvailable(phone);
        Long revision=lockLocation(request.locationId());checkUnassigned(revision);
        if(db.queryForObject("SELECT count(*) FROM operator_onboarding WHERE location_id=? AND status IN ('INVITED','SUBMITTED','CHANGES_REQUIRED','APPROVED')",Integer.class,request.locationId())>0)
            throw conflict("existing_onboarding_revoke_or_reissue");
        String token=issueToken();
        Long id=db.queryForObject("""
            INSERT INTO operator_onboarding(location_id,expected_revision_id,invited_business,contact_name,email,phone,status,invite_hash,invite_expires_at,created_by,
              terms_id,offered_at,agreement_required,cc,platform_commission,space_commission,settlement_cycle)
            VALUES (?,?,?,?,?,?,'INVITED',?,now()+make_interval(days => ?),?,?,now(),false,?,?,?,?) RETURNING id
            """,Long.class,request.locationId(),revision,required(request.businessName(),200),required(request.contactName(),160),email,phone,digest(token),days,auth.getName(),
            terms,String.join("\n",cc),PLATFORM_FEE,REVENUE_SHARE,request.settlementCycle());
        remember(request,cc);
        audit(id,"INVITED",auth.getName());return Map.of("id",id,"token",token);
    }
    @PostMapping("/admin/operator-onboarding/{id}/reissue")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> reissue(@PathVariable long id,@RequestBody(required=false) Invitation request,Authentication auth){
        var a=lockAdmin(id);String status=(String)a.get("status");
        if(a.get("suggestions_at")!=null)throw conflict("answer_suggestions_first");
        String token=issueToken();boolean activation="APPROVED".equals(status);
        if(activation)db.update("UPDATE operator_onboarding SET activation_hash=?,activation_expires_at=now()+interval '7 days',updated_at=now() WHERE id=?",digest(token),id);
        else if(Set.of("INVITED","CHANGES_REQUIRED").contains(status)&&request!=null){
            // Sent again with today's wording, or what was agreed with this operator, and with any detail that was corrected.
            if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_agreement WHERE onboarding_id=? AND state IN ('ISSUED','EXECUTION_RECORDED'))",Boolean.class,id)))throw conflict("cancel_unsigned_agreement_before_changing_application");
            String email=email(request.email()),phone=phone(request.phone());
            assertPhoneAvailable(phone);cycle(request);
            List<String> cc=PartnerOnboardingController.copies(request.cc(),email);
            db.update("""
                UPDATE operator_onboarding SET invited_business=?,contact_name=?,email=?,phone=?,cc=?,platform_commission=coalesce(platform_commission,?),space_commission=coalesce(space_commission,?),settlement_cycle=?,
                  terms_id=CASE WHEN offer_text IS NULL THEN ? ELSE terms_id END,offered_at=now(),opened_at=NULL,agreement_required=false,invite_hash=?,invite_expires_at=now()+make_interval(days => ?),updated_at=now() WHERE id=?
                """,required(request.businessName(),200),required(request.contactName(),160),email,phone,String.join("\n",cc),PLATFORM_FEE,REVENUE_SHARE,request.settlementCycle(),
                latestTerms(),digest(token),days(request),id);
            remember(request,cc);
        }
        else if(Set.of("INVITED","CHANGES_REQUIRED").contains(status))db.update("UPDATE operator_onboarding SET invite_hash=?,invite_expires_at=now()+interval '7 days',updated_at=now() WHERE id=?",digest(token),id);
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
        if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_agreement WHERE onboarding_id=? AND state IN ('ISSUED','EXECUTION_RECORDED'))",Boolean.class,id)))throw conflict("cancel_unsigned_agreement_before_changing_application");
        String token=issueToken();
        // They sign again after a correction, so the link carries the wording of today. Applications from before online signing get the usual rates. Payouts are made for each business day.
        db.update("""
            UPDATE operator_onboarding SET terms_id=CASE WHEN offer_text IS NULL THEN ? ELSE terms_id END,offered_at=now(),opened_at=NULL,agreement_required=false,platform_commission=coalesce(platform_commission,7),
              space_commission=coalesce(space_commission,10),settlement_cycle='DAILY' WHERE id=?
            """,latestTerms(),id);
        db.update("UPDATE operator_onboarding SET status='CHANGES_REQUIRED',review_note=?,invite_hash=?,invite_expires_at=now()+interval '7 days',updated_at=now() WHERE id=?",required(request.note(),1000),digest(token),id);
        audit(id,"CHANGES_REQUIRED",auth.getName());return Map.of("id",id,"token",token);
    }
    @PostMapping("/admin/operator-onboarding/{id}/approve")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> approve(@PathVariable long id,@RequestBody Approval request,Authentication auth){
        var a=lockAdmin(id);if(!"SUBMITTED".equals(a.get("status")))throw conflict("application_not_submitted");
        if(!request.verified())throw bad("verify_business_and_agreement");
        if(!Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_onboarding_bank WHERE onboarding_id=? AND verified_at IS NOT NULL)",Boolean.class,id)))throw conflict("verify_payout_bank_account_first");
        if(a.get("terms_id")!=null){
            if(!Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_signed_agreement WHERE onboarding_id=?)",Boolean.class,id)))throw conflict("agreement_not_signed");
            // Agreed when the invitation went out. How often they are paid is part of what they signed.
            request=new Approval((BigDecimal)a.get("platform_commission"),(BigDecimal)a.get("space_commission"),(String)a.get("settlement_cycle"),"Signed online",true);
        }
        // Validate rates using the operating model's existing policy.
        OperatingModelController.validate(new OperatingModelController.ModelRequest("OPERATOR_MANAGED",1L,request.platformCommission(),request.spaceCommission(),request.settlementCycle(),null));
        if(Boolean.TRUE.equals(a.get("agreement_required"))){
            var g=verifiedAgreement(id);
            if(!OperatorAgreementController.reference(number(g,"id")).equals(request.agreementReference())
              ||((BigDecimal)g.get("platform_commission")).compareTo(request.platformCommission())!=0
              ||((BigDecimal)g.get("space_commission")).compareTo(request.spaceCommission())!=0
              ||!Objects.equals(g.get("settlement_cycle"),request.settlementCycle()))
                throw conflict("approval_must_match_executed_agreement");
        }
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
        return result;
    }
    @PostMapping("/public/operator-onboarding/submit")
    @Transactional
    public Map<String,Object> submit(@RequestBody Application request){
        var a=byToken(request.token(),false,true);
        if(a.get("terms_id")!=null)throw conflict("sign_agreement_to_submit");
        save(db,a,request);
        db.update("UPDATE operator_onboarding SET invite_hash=NULL WHERE id=?",number(a,"id"));
        audit(number(a,"id"),"SUBMITTED","invite-holder");return Map.of("status","SUBMITTED");
    }
    /** Checks and saves the business and bank details. Bank details already given may be left empty after a correction. */
    static void save(JdbcTemplate db,Map<String,Object> a,Application request){
        long id=number(a,"id");
        boolean known=a.get("terms_id")!=null&&Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_onboarding_bank WHERE onboarding_id=?)",Boolean.class,id));
        check(request,known);
        if(!known||optional(request.accountNumber(),34)!=null)saveBank(db,id,bankOf(request));
        String gst=optional(request.gstin(),15);
        db.update("""
            UPDATE operator_onboarding SET legal_name=?,trade_name=?,business_type=?,business_address=?,gstin=?,fssai=?,
              declaration_at=now(),status='SUBMITTED',updated_at=now() WHERE id=?
            """,required(request.legalName(),200),optional(request.tradeName(),200),request.businessType(),required(request.businessAddress(),1000),gst==null?null:gst.toUpperCase(java.util.Locale.ROOT),optional(request.fssai(),14),id);
    }
    private static BankDetails bankOf(Application request){return new BankDetails(request.accountHolder(),request.bankName(),request.accountNumber(),request.confirmAccountNumber(),request.ifsc());}
    /** bankKnown: we already have an account, so an empty one keeps it. */
    static void check(Application request,boolean bankKnown){
        if(!request.declaration())throw bad("declaration_required");
        if(request.businessType()==null||!Set.of("SOLE_PROPRIETOR","PARTNERSHIP","LLP","PRIVATE_LIMITED","OTHER").contains(request.businessType()))throw bad("business_type_required");
        String gst=optional(request.gstin(),15),fssai=optional(request.fssai(),14);
        if(gst!=null&&!gst.toUpperCase(java.util.Locale.ROOT).matches("[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]"))throw bad("invalid_gstin");
        if(fssai!=null&&!fssai.matches("[0-9]{14}"))throw bad("invalid_fssai");
        required(request.legalName(),200);optional(request.tradeName(),200);required(request.businessAddress(),1000);
        if(!bankKnown||optional(request.accountNumber(),34)!=null)checkBank(bankOf(request));
    }
    private static void checkBank(BankDetails bank){
        required(bank.accountHolder(),160);required(bank.bankName(),160);
        String number=required(bank.accountNumber(),34);
        if(!number.matches("[0-9]{6,34}")||!number.equals(required(bank.confirmAccountNumber(),34)))throw bad("invalid_or_mismatched_account_number");
        if(!required(bank.ifsc(),11).toUpperCase(java.util.Locale.ROOT).matches("[A-Z]{4}0[A-Z0-9]{6}"))throw bad("invalid_ifsc");
    }
    private static void saveBank(JdbcTemplate db,long id,BankDetails bank){
        checkBank(bank);
        String holder=required(bank.accountHolder(),160),name=required(bank.bankName(),160);
        String number=required(bank.accountNumber(),34);
        String ifsc=required(bank.ifsc(),11).toUpperCase(java.util.Locale.ROOT);
        db.update("""
            INSERT INTO operator_onboarding_bank(onboarding_id,account_holder,bank_name,account_number,ifsc)
            VALUES (?,?,?,?,?) ON CONFLICT(onboarding_id) DO UPDATE SET
            account_holder=excluded.account_holder,bank_name=excluded.bank_name,account_number=excluded.account_number,
            ifsc=excluded.ifsc,verified_at=NULL,verified_by=NULL,verification_reference=NULL,updated_at=now()
            """,id,holder,name,number,ifsc);
    }
    @GetMapping("/admin/operator-onboarding/{id}/bank")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public org.springframework.http.ResponseEntity<Map<String,Object>> bank(@PathVariable long id,Authentication auth){
        lockAdmin(id);
        var rows=db.queryForList("SELECT account_holder AS \"accountHolder\",bank_name AS \"bankName\",account_number AS \"accountNumber\",ifsc FROM operator_onboarding_bank WHERE onboarding_id=?",id);
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND,"bank_details_missing");
        audit(id,"BANK_DETAILS_VIEWED",auth.getName());
        return org.springframework.http.ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore()).body(rows.get(0));
    }
    @PostMapping("/admin/operator-onboarding/{id}/bank")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> updateBank(@PathVariable long id,@RequestBody BankDetails request,Authentication auth){
        var a=lockAdmin(id);
        if(!Set.of("ACTIVE","APPROVED","SUBMITTED").contains(a.get("status")))throw conflict("bank_update_not_allowed");
        if(a.get("operator_id")!=null){
            db.queryForList("SELECT id FROM locations WHERE id=? FOR UPDATE",number(a,"location_id"));
            if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_payout p JOIN operator_settlement_draft d ON d.id=p.draft_id WHERE d.operator_id=? AND p.state IN ('REQUESTED','RECORDED'))",Boolean.class,a.get("operator_id"))))throw conflict("payout_pending_bank_update_blocked");
        }
        saveBank(db,id,request);audit(id,"BANK_DETAILS_UPDATED",auth.getName());return Map.of("status","UNVERIFIED");
    }
    @PostMapping("/admin/operator-onboarding/{id}/bank/verify")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @Transactional
    public Map<String,Object> verifyBank(@PathVariable long id,@RequestBody BankVerification request,Authentication auth){
        var a=lockAdmin(id);
        if(!Set.of("ACTIVE","APPROVED","SUBMITTED").contains(a.get("status")))throw conflict("bank_verification_not_allowed");
        int changed=db.update("UPDATE operator_onboarding_bank SET verified_at=now(),verified_by=?,verification_reference=? WHERE onboarding_id=?",auth.getName(),required(request.reference(),200),id);
        if(changed!=1)throw conflict("bank_details_missing");
        audit(id,"BANK_VERIFIED",auth.getName());return Map.of("status","VERIFIED");
    }
    @PostMapping("/public/operator-onboarding/activation")
    public Map<String,Object> activation(@RequestBody Token request){
        var a=byToken(request.token(),true,false);
        var result=new java.util.LinkedHashMap<String,Object>();
        result.putAll(Map.of("legalName",a.get("legal_name"),"contactName",a.get("contact_name"),"phone",a.get("phone"),"locationName",db.queryForObject("SELECT name FROM locations WHERE id=?",String.class,number(a,"location_id")),
            "signedOnline",a.get("terms_id")!=null));
        if(a.get("terms_id")!=null)return result;
        result.putAll(Map.of("settlementCycle",a.get("settlement_cycle"),"agreementReference",a.get("agreement_reference")));
        if(Boolean.TRUE.equals(a.get("agreement_required"))){
            var g=verifiedAgreement(number(a,"id"));
            result.put("agreementHash",g.get("executed_hash"));result.put("terms",g.get("terms_text"));
            result.put("agreementRequired",true);
        }
        return result;
    }
    @PostMapping("/public/operator-onboarding/activate")
    @Transactional
    public Map<String,Object> activate(@RequestBody Activation request){
        var a=byToken(request.token(),true,true);
        if(!request.accepted())throw bad("agreement_acceptance_required");
        if(!Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_onboarding_bank WHERE onboarding_id=? AND verified_at IS NOT NULL)",Boolean.class,number(a,"id"))))throw conflict("verify_payout_bank_account_first");
        if(request.password()==null||request.password().length()<12||request.password().getBytes(StandardCharsets.UTF_8).length>72)throw bad("password_min_12_max_72_bytes");
        long id=number(a,"id"),location=number(a,"location_id");
        if(Boolean.TRUE.equals(a.get("agreement_required"))){
            var g=verifiedAgreement(id);
            if(!Objects.equals(request.agreementHash(),g.get("executed_hash")))throw conflict("review_current_executed_agreement");
            if(db.update("UPDATE operator_agreement SET accepted_at=now(),accepted_hash=executed_hash WHERE id=? AND state='EXECUTION_RECORDED' AND accepted_at IS NULL",number(g,"id"))!=1)throw conflict("agreement_already_accepted");
            db.update("INSERT INTO operator_agreement_audit(agreement_id,event,actor,detail) VALUES (?,'TERMS_ACCEPTED','activation-link-holder',?)",number(g,"id"),request.agreementHash());
        }
        Long current=lockLocation(location);
        if(!Objects.equals(current,a.get("expected_revision_id")))throw conflict("location_configuration_changed_contact_super_admin");
        checkUnassigned(current);
        String phone=(String)a.get("phone");assertPhoneAvailable(phone);
        if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM food_court_operator WHERE lower(trim(legal_name))=lower(trim(?)))",Boolean.class,a.get("legal_name"))))
            throw conflict("operator_already_registered_contact_super_admin");
        var margin=a.get("terms_id")==null?null:ItemPricingController.rates(db); // A paper agreement has its own.
        Long operator=db.queryForObject("INSERT INTO food_court_operator(legal_name,contact_name,contact_phone,created_by) VALUES (?,?,?,?) RETURNING id",Long.class,a.get("legal_name"),a.get("contact_name"),phone,a.get("approved_by"));
        User u=users.saveAndFlush(User.builder().name((String)a.get("contact_name")).phone(phone).password(encoder.encode(request.password())).role(UserRole.ADMIN).isAdmin(true).isSuperUser(false).active(true).termsAccepted(false).mustChangePassword(false).build());
        db.update("INSERT INTO food_court_operator_user(user_id,operator_id,created_by) VALUES (?,?,?)",u.getId(),operator,a.get("approved_by"));
        db.update("""
            INSERT INTO location_operating_model_revision(location_id,operating_model,operator_id,platform_commission,space_commission,settlement_cycle,created_by)
            VALUES (?,'OPERATOR_MANAGED',?,?,?,?,?)
            """,location,operator,margin==null?a.get("platform_commission"):margin.platformFee(),margin==null?a.get("space_commission"):margin.revenueShare(),a.get("settlement_cycle"),a.get("approved_by"));
        // Reuse the existing location-scoped Admin permission model, not a parallel role.
        db.update("UPDATE users SET default_location_id=? WHERE id=?",location,u.getId());
        db.update("INSERT INTO user_location_access(user_id,location_id,role,active) VALUES (?,?,'ADMIN',true)",u.getId(),location);
        db.update("UPDATE operator_onboarding SET status='ACTIVE',operator_id=?,user_id=?,activated_at=now(),activation_hash=NULL,updated_at=now() WHERE id=?",operator,u.getId(),id);
        audit(id,"ACTIVATED","activation-link-holder");return Map.of("status","ACTIVE");
    }

    private Map<String,Object> verifiedAgreement(long id){
        var rows=db.queryForList("SELECT id,platform_commission,space_commission,settlement_cycle,executed_hash,terms_text,effective_to FROM operator_agreement WHERE onboarding_id=? AND state='EXECUTION_RECORDED' AND effective_to>=? AND executed_pdf IS NOT NULL",id,com.broandbro.qrapp.time.BusinessTime.today());
        if(rows.size()!=1)throw conflict("verified_executed_agreement_required");
        return rows.get(0);
    }
    @PostMapping("/public/operator-onboarding/agreement-pdf")
    public org.springframework.http.ResponseEntity<byte[]> activationAgreement(@RequestBody Token request){
        var a=byToken(request.token(),true,false);
        if(!Boolean.TRUE.equals(a.get("agreement_required")))throw invalidLink();
        var g=verifiedAgreement(number(a,"id"));
        byte[] data=db.queryForObject("SELECT executed_pdf FROM operator_agreement WHERE id=?",byte[].class,number(g,"id"));
        return OperatorAgreementController.pdfResponse(number(g,"id"),true,data);
    }
}
