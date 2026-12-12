package com.broandbro.qrapp.controller;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/agreements/lifecycle")
@Transactional
public class AgreementLifecycleController {
 private final JdbcTemplate db;private final OperatorAgreementController agreements;
 public AgreementLifecycleController(JdbcTemplate db,OperatorAgreementController agreements){this.db=db;this.agreements=agreements;}
 private static final String META="""
 SELECT r.id,r.agreement_id AS "agreementId",r.kind,r.state,r.reason,r.proposed_date AS "proposedDate",
 r.requested_by AS "requestedBy",r.requested_at AS "requestedAt",r.reviewed_at AS "reviewedAt",
 r.review_reference AS "reviewReference",g.effective_to AS "effectiveTo",l.name AS "locationName"
 FROM agreement_lifecycle_request r JOIN operator_agreement g ON g.id=r.agreement_id
 JOIN operator_onboarding a ON a.id=g.onboarding_id JOIN locations l ON l.id=a.location_id
 """;
 private static ResponseStatusException bad(String message){return new ResponseStatusException(HttpStatus.BAD_REQUEST,message);}
 private static ResponseStatusException conflict(String message){return new ResponseStatusException(HttpStatus.CONFLICT,message);}
 private static String required(String value,int max){if(value==null||value.isBlank()||value.length()>max)throw bad("lifecycle_information_required");return value.trim();}
 private void audit(long id,String event,String actor,String detail){db.update("INSERT INTO agreement_lifecycle_audit(request_id,event,actor,detail) VALUES(?,?,?,?)",id,event,actor,detail);}
 private void ensureScope(Authentication auth,Long loc,long agreement){
  if(loc==null||agreements.mine(auth,loc).stream().noneMatch(a->((Number)a.get("id")).longValue()==agreement))
   throw new ResponseStatusException(HttpStatus.NOT_FOUND,"agreement_not_found");
 }
 @GetMapping @PreAuthorize("hasRole('SUPER_ADMIN')")
 public List<Map<String,Object>> all(){return db.queryForList(META+" ORDER BY r.id DESC LIMIT 200");}
 @GetMapping("/expiry") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public List<Map<String,Object>> expiry(){
  return db.queryForList("""
   SELECT g.id,a.legal_name AS "operatorName",l.name AS "locationName",g.effective_to AS "effectiveTo",
    g.effective_to-CAST(? AS DATE) AS "daysRemaining"
   FROM operator_agreement g JOIN operator_onboarding a ON a.id=g.onboarding_id JOIN locations l ON l.id=a.location_id
   WHERE g.state='EXECUTION_RECORDED' AND a.status='ACTIVE'
    AND a.operator_id=(SELECT v.operator_id FROM location_operating_model_revision v WHERE v.location_id=a.location_id ORDER BY v.id DESC LIMIT 1)
    AND g.effective_to<=? ORDER BY g.effective_to LIMIT 200
   """,com.broandbro.qrapp.time.BusinessTime.today(),com.broandbro.qrapp.time.BusinessTime.today().plusDays(60));
 }
 public record Request(long agreementId,String kind,String reason,LocalDate proposedDate){}
 @PostMapping("/mine") @PreAuthorize("hasRole('ADMIN')")
 public Map<String,Object> requestMine(Authentication auth,@RequestParam Long locationId,@RequestBody Request r){
  ensureScope(auth,locationId,r.agreementId());return create(auth,r);
 }
 @PostMapping @PreAuthorize("hasRole('SUPER_ADMIN')")
 public Map<String,Object> request(Authentication auth,@RequestBody Request r){return create(auth,r);}
 private Map<String,Object> create(Authentication auth,Request r){
  if(r.kind()==null||!Set.of("RENEWAL","AMENDMENT","TERMINATION").contains(r.kind()))throw bad("invalid_request_kind");
  if(r.proposedDate()!=null&&r.proposedDate().isBefore(com.broandbro.qrapp.time.BusinessTime.today()))throw bad("proposed_date_in_past");
  var rows=db.queryForList("SELECT g.id FROM operator_agreement g JOIN operator_onboarding a ON a.id=g.onboarding_id WHERE g.id=? AND g.state='EXECUTION_RECORDED' AND a.status='ACTIVE' FOR UPDATE OF a,g",r.agreementId());
  if(rows.size()!=1)throw conflict("active_executed_agreement_required");
  if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM agreement_lifecycle_request WHERE agreement_id=? AND kind=? AND state IN ('OPEN','IN_REVIEW'))",Boolean.class,r.agreementId(),r.kind())))throw conflict("lifecycle_request_already_open");
  Long id=db.queryForObject("INSERT INTO agreement_lifecycle_request(agreement_id,kind,reason,proposed_date,requested_by) VALUES(?,?,?,?,?) RETURNING id",Long.class,r.agreementId(),r.kind(),required(r.reason(),2000),r.proposedDate(),auth.getName());
  audit(id,"OPENED",auth.getName(),null);return Map.of("id",id,"state","OPEN");
 }
 @GetMapping("/mine") @PreAuthorize("hasRole('ADMIN')")
 public List<Map<String,Object>> mine(Authentication auth,@RequestParam Long locationId){
  var allowed=agreements.mine(auth,locationId).stream().map(a->((Number)a.get("id")).longValue()).toList();
  if(allowed.isEmpty())return List.of();
  var list=new ArrayList<Map<String,Object>>();for(Long id:allowed)list.addAll(db.queryForList(META+" WHERE r.agreement_id=? ORDER BY r.id DESC LIMIT 100",id));return list;
 }
 public record Decision(String state,String reference,boolean confirmed){}
 @PostMapping("/{id}/review") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public Map<String,Object> review(Authentication auth,@PathVariable long id,@RequestBody Decision r){
  if(!r.confirmed()||r.state()==null||!Set.of("IN_REVIEW","DECLINED","RESOLVED").contains(r.state()))throw bad("confirm_lifecycle_review");
  String ref=required(r.reference(),1000);
  if(db.update("UPDATE agreement_lifecycle_request SET state=?,review_reference=?,reviewed_by=?,reviewed_at=now() WHERE id=? AND state IN ('OPEN','IN_REVIEW')",r.state(),ref,auth.getName(),id)!=1)throw conflict("request_not_open");
  audit(id,r.state(),auth.getName(),ref);
  // Deliberately no change to agreement, commissions, access or legal obligations.
  return Map.of("state",r.state());
 }
 @PostMapping("/mine/{id}/withdraw") @PreAuthorize("hasRole('ADMIN')")
 public Map<String,Object> withdraw(Authentication auth,@RequestParam Long locationId,@PathVariable long id){
  var rows=db.queryForList("SELECT agreement_id FROM agreement_lifecycle_request WHERE id=?",id);
  if(rows.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND,"request_not_found");
  ensureScope(auth,locationId,((Number)rows.get(0).get("agreement_id")).longValue());
  if(db.update("UPDATE agreement_lifecycle_request SET state='WITHDRAWN' WHERE id=? AND requested_by=? AND state='OPEN'",id,auth.getName())!=1)throw conflict("request_not_withdrawable");
  audit(id,"WITHDRAWN",auth.getName(),null);return Map.of("state","WITHDRAWN");
 }
}
