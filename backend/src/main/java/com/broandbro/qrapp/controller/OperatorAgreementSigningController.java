package com.broandbro.qrapp.controller;
import java.io.IOException;
import java.util.*;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/public/operator-agreement")
@Transactional
public class OperatorAgreementSigningController {
 private final JdbcTemplate db;
 public OperatorAgreementSigningController(JdbcTemplate db){this.db=db;}
 public record Token(String token){}
 private static ResponseStatusException invalid(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"signing_link_invalid_or_expired");}
 private Map<String,Object> resolve(String token,boolean lock){
  String digest=OperatorOnboardingController.digest(token);
  var ids=db.queryForList("SELECT g.onboarding_id FROM operator_agreement_signing_request sr JOIN operator_agreement g ON g.id=sr.agreement_id WHERE sr.token_hash=?",digest);
  if(ids.size()!=1)throw invalid();
  if(lock)db.queryForList("SELECT id FROM operator_onboarding WHERE id=? FOR UPDATE",ids.get(0).get("onboarding_id"));
  var rows=db.queryForList("""
   SELECT g.id,g.unsigned_hash,g.operator_signer,g.company_name,g.company_signer,g.terms_text,g.effective_from,g.effective_to,
    a.legal_name,l.name AS location_name
   FROM operator_agreement_signing_request sr JOIN operator_agreement g ON g.id=sr.agreement_id
   JOIN operator_onboarding a ON a.id=g.onboarding_id JOIN locations l ON l.id=a.location_id
   WHERE sr.token_hash=? AND sr.expires_at>now() AND sr.returned_at IS NULL AND g.state='ISSUED' AND a.status='SUBMITTED'
   """,digest);
  if(rows.size()!=1)throw invalid();return rows.get(0);
 }
 @PostMapping("/review")
 public ResponseEntity<Map<String,Object>> review(@RequestBody Token request){
  var g=resolve(request.token(),false);
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(g);
 }
 @PostMapping("/pdf")
 public ResponseEntity<byte[]> pdf(@RequestBody Token request){
  var g=resolve(request.token(),false);long id=((Number)g.get("id")).longValue();
  byte[] bytes=db.queryForObject("SELECT unsigned_pdf FROM operator_agreement WHERE id=?",byte[].class,id);
  return OperatorAgreementController.pdfResponse(id,false,bytes);
 }
 @PostMapping(value="/return",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
 public ResponseEntity<Map<String,Object>> returned(@RequestParam String token,@RequestParam String issuedHash,@RequestParam String signer,@RequestParam boolean confirmed,@RequestParam MultipartFile document)throws IOException{
  var g=resolve(token,true);long id=((Number)g.get("id")).longValue();
  if(!confirmed||!Objects.equals(issuedHash,g.get("unsigned_hash"))||signer==null||!signer.trim().equalsIgnoreCase((String)g.get("operator_signer")))
   throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"matching_signatory_and_document_required");
  if(document.isEmpty()||document.getSize()>8*1024*1024)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"pdf_size_invalid");
  byte[] bytes=document.getBytes();
  try(PDDocument pdf=Loader.loadPDF(bytes)){if(pdf.isEncrypted()||pdf.getNumberOfPages()<1||pdf.getNumberOfPages()>250)throw new IOException("invalid");}
  catch(IOException e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_returned_pdf");}
  String hash=OperatorAgreementController.hash(bytes);
  if(hash.equals(issuedHash))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"unsigned_pdf_cannot_be_returned");
  if(db.update("UPDATE operator_agreement_signing_request SET returned_pdf=?,returned_hash=?,returned_at=now(),returned_signer=?,token_hash=NULL WHERE agreement_id=? AND token_hash=? AND returned_at IS NULL AND expires_at>now()",bytes,hash,signer.trim(),id,OperatorOnboardingController.digest(token))!=1)throw invalid();
  db.update("INSERT INTO operator_agreement_audit(agreement_id,event,actor,detail) VALUES (?,'OPERATOR_COPY_RETURNED','signing-link-holder',?)",id,hash);
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("status","RETURNED_FOR_VERIFICATION"));
 }
}
