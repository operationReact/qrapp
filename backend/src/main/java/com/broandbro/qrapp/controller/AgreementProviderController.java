package com.broandbro.qrapp.controller;
import com.broandbro.qrapp.service.AgreementLeegalityClient;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/agreements/provider")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class AgreementProviderController {
 private final JdbcTemplate db;private final AgreementLeegalityClient client;private final TransactionTemplate tx;
 public AgreementProviderController(JdbcTemplate db,AgreementLeegalityClient client,TransactionTemplate tx){this.db=db;this.client=client;this.tx=tx;}
 private static ResponseStatusException fail(HttpStatus status,String message){return new ResponseStatusException(status,message);}
 private static String required(String s,int max){if(s==null||s.isBlank()||s.length()>max)throw fail(HttpStatus.BAD_REQUEST,"provider_information_required");return s.trim();}
 private static String email(String value){String s=required(value,254);if(!s.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"))throw fail(HttpStatus.BAD_REQUEST,"invalid_signer_email");return s;}
 @GetMapping("/configuration") public Map<String,Object> configuration(){return Map.of("provider","LEEGALITY","mode",client.mode(),"enabled",client.enabled());}
 private static final String SELECT="SELECT agreement_id AS \"agreementId\",provider,environment,irn,document_id AS \"documentId\",state,stamp_series AS \"stampSeries\",stamp_review_reference AS \"stampReviewReference\",created_at AS \"createdAt\",last_checked_at AS \"lastCheckedAt\",response_hash AS \"responseHash\" FROM agreement_provider_request WHERE agreement_id=?";
 @GetMapping("/{id}") public Map<String,Object> status(@PathVariable long id){var rows=db.queryForList(SELECT,id);return rows.isEmpty()?Map.of("state","NOT_SUBMITTED"):rows.get(0);}
 public record Submission(String companyEmail,String operatorEmail,String stampSeries,String stampReviewReference,boolean confirmed){}
 @PostMapping("/{id}/submit")
 public Map<String,Object> submit(@PathVariable long id,@RequestBody Submission r,Authentication auth){
  if(!client.enabled())throw fail(HttpStatus.SERVICE_UNAVAILABLE,"agreement_provider_not_configured");
  if(r==null||!r.confirmed())throw fail(HttpStatus.BAD_REQUEST,"confirm_provider_submission_and_charges");
  String companyEmail=email(r.companyEmail()),operatorEmail=email(r.operatorEmail());
  if(companyEmail.equalsIgnoreCase(operatorEmail))throw fail(HttpStatus.BAD_REQUEST,"distinct_signer_addresses_required");
  String stamp=r.stampSeries()==null||r.stampSeries().isBlank()?null:required(r.stampSeries(),160);
  String review=required(r.stampReviewReference(),500);
  String mode=client.mode(),irn="BB-AGR-"+id+"-"+mode;
  var request=tx.execute(t->{
   var rows=db.queryForList("""
    SELECT g.*,a.status AS onboarding_status,a.id AS application_id
    FROM operator_agreement g JOIN operator_onboarding a ON a.id=g.onboarding_id WHERE g.id=? FOR UPDATE OF a,g
    """,id);
   if(rows.size()!=1)throw fail(HttpStatus.NOT_FOUND,"agreement_not_found");
   var g=rows.get(0);
   if(!"ISSUED".equals(g.get("state"))||!"SUBMITTED".equals(g.get("onboarding_status"))||!"OPERATING_SERVICES".equals(g.get("instrument_type")))
    throw fail(HttpStatus.CONFLICT,"agreement_not_eligible_for_digital_execution");
   if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_agreement_signing_request WHERE agreement_id=?)",Boolean.class,id)))
    throw fail(HttpStatus.CONFLICT,"external_signing_already_requested");
   int reserved=db.update("""
    INSERT INTO agreement_provider_request(agreement_id,provider,environment,irn,state,unsigned_hash,stamp_series,stamp_review_reference,company_email,operator_email,requested_by)
    VALUES(?,'LEEGALITY',?,?,'SUBMISSION_RESERVED',?,?,?,?,?,?) ON CONFLICT(agreement_id) DO NOTHING
    """,id,mode,irn,g.get("unsigned_hash"),stamp,review,companyEmail,operatorEmail,auth.getName());
   if(reserved!=1)throw fail(HttpStatus.CONFLICT,"provider_request_already_reserved_reconcile_before_retry");
   db.update("INSERT INTO operator_agreement_audit(agreement_id,event,actor,detail) VALUES (?,'PROVIDER_REQUEST_RESERVED',?,?)",id,auth.getName(),irn);
   return AgreementLeegalityClient.payload(irn,(byte[])g.get("unsigned_pdf"),(String)g.get("operator_signer"),operatorEmail,(String)g.get("company_signer"),companyEmail,stamp);
  });
  try{
   JsonNode result=client.create(request);String providerId=documentId(result);
   if(providerId==null){unknown(id);return status(id);}
   db.update("UPDATE agreement_provider_request SET document_id=?,state='SUBMITTED',response_hash=?,last_checked_at=now() WHERE agreement_id=? AND state='SUBMISSION_RESERVED'",providerId,hash(result),id);
   return status(id);
  }catch(Exception e){unknown(id);return status(id);}
 }
 private void unknown(long id){db.update("UPDATE agreement_provider_request SET state='OUTCOME_UNKNOWN',last_checked_at=now() WHERE agreement_id=? AND state='SUBMISSION_RESERVED'",id);}
 static String documentId(JsonNode response){
  if(response==null)return null;
  JsonNode data=response.path("data");String value=data.path("documentId").asText("");
  if(value.isEmpty())value=response.path("documentId").asText("");
  return value.matches("[A-Za-z0-9_-]{1,160}")?value:null;
 }
 private static String hash(JsonNode response){return OperatorAgreementController.hash(response.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 @PostMapping("/{id}/refresh")
 public Map<String,Object> refresh(@PathVariable long id,Authentication auth){
  var record=status(id);if(!client.enabled()||!client.mode().equals(record.get("environment")))throw fail(HttpStatus.SERVICE_UNAVAILABLE,"provider_environment_unavailable");
  String doc=(String)record.get("documentId");if(doc==null)throw fail(HttpStatus.CONFLICT,"provider_document_id_missing_reconcile_dashboard");
  try{
   JsonNode result=client.details(doc);String observed=documentId(result);
   if(!doc.equals(observed))throw fail(HttpStatus.BAD_GATEWAY,"provider_document_mismatch");
   db.update("UPDATE agreement_provider_request SET state='RESPONSE_RECEIVED',response_hash=?,last_checked_at=now() WHERE agreement_id=?",hash(result),id);
   var out=new LinkedHashMap<>(status(id));JsonNode data=result.path("data");
   String external=data.path("status").asText("");
   if(external.matches("[A-Za-z0-9_ -]{1,80}"))out.put("providerStatus",external);
   out.put("message","Provider response retrieved. Review the original document, signer certificates, audit trail and stamp evidence in the provider dashboard before recording execution.");
   return out;
  }catch(ResponseStatusException e){throw e;}catch(Exception e){throw fail(HttpStatus.BAD_GATEWAY,"provider_details_unavailable");}
 }
}
