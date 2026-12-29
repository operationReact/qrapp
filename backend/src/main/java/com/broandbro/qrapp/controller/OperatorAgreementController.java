package com.broandbro.qrapp.controller;

import java.io.*;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.*;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/agreements")
@Transactional
public class OperatorAgreementController {
 private final JdbcTemplate db;
 private final CompanySignature company;
 public OperatorAgreementController(JdbcTemplate db,CompanySignature company){this.db=db;this.company=company;}
 private static ResponseStatusException bad(String reason){return new ResponseStatusException(HttpStatus.BAD_REQUEST,reason);}
 private static ResponseStatusException conflict(String reason){return new ResponseStatusException(HttpStatus.CONFLICT,reason);}
 private static ResponseStatusException missing(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"agreement_not_found");}
 private static String required(String value,int max){if(value==null||value.isBlank()||value.length()>max)throw bad("required_agreement_information");return value.trim();}
 static String hash(byte[] bytes){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}catch(Exception e){throw new IllegalStateException(e);}}
 static String reference(long id){return "BB-AGR-"+id;}
 static final String METADATA="""
   SELECT g.id,g.onboarding_id AS "onboardingId",g.revision,g.state,g.company_name AS "companyName",
    g.company_signer AS "companySigner",g.operator_signer AS "operatorSigner",g.jurisdiction,g.instrument_type AS "instrumentType",
    g.effective_from AS "effectiveFrom",g.effective_to AS "effectiveTo",g.platform_commission AS "platformCommission",
    g.space_commission AS "spaceCommission",g.settlement_cycle AS "settlementCycle",g.unsigned_hash AS "unsignedHash",
    g.executed_hash AS "executedHash",g.execution_method AS "executionMethod",g.executed_recorded_at AS "executionRecordedAt",
    g.accepted_at AS "acceptedAt",g.created_at AS "createdAt",a.legal_name AS "operatorName",l.name AS "locationName",
    sr.expires_at AS "signingLinkExpiresAt",sr.returned_at AS "returnedAt",sr.returned_hash AS "returnedHash",
    t.title AS "templateTitle",t.version AS "templateVersion"
   FROM operator_agreement g JOIN operator_onboarding a ON a.id=g.onboarding_id
   JOIN locations l ON l.id=a.location_id JOIN agreement_template t ON t.id=g.template_id
   LEFT JOIN operator_agreement_signing_request sr ON sr.agreement_id=g.id
   """;
 private Map<String,Object> onboarding(long id){var rows=db.queryForList("SELECT * FROM operator_onboarding WHERE id=? FOR UPDATE",id);if(rows.size()!=1)throw missing();return rows.get(0);}
 private Map<String,Object> agreement(long id){var rows=db.queryForList("SELECT * FROM operator_agreement WHERE id=?",id);if(rows.size()!=1)throw missing();return rows.get(0);}
 private void audit(long id,String action,String actor,String detail){db.update("INSERT INTO operator_agreement_audit(agreement_id,event,actor,detail) VALUES(?,?,?,?)",id,action,actor,detail);}
 @GetMapping("/templates") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public List<Map<String,Object>> templates(){return db.queryForList("SELECT id,title,version,body,terms,review_reference AS \"reviewReference\",reviewed_at AS \"reviewedAt\" FROM agreement_template ORDER BY id DESC LIMIT 100");}
 public record Template(String title,String version,String body,String terms){}
 @PostMapping("/templates") @PreAuthorize("hasRole('SUPER_ADMIN')") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> template(@RequestBody Template r,Authentication auth){
  Long id=db.queryForObject("INSERT INTO agreement_template(title,version,body,terms,created_by) VALUES(?,?,?,?,?) RETURNING id",Long.class,required(r.title(),160),required(r.version(),40),required(r.body(),30000),required(r.terms(),15000),auth.getName());return Map.of("id",id);
 }
 public record Review(String reference,boolean confirmed){}
 @PostMapping("/templates/{id}/review") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public Map<String,Object> review(@PathVariable long id,@RequestBody Review r,Authentication auth){
  if(!r.confirmed())throw bad("review_confirmation_required");
  if(db.update("UPDATE agreement_template SET reviewed_at=now(),reviewed_by=?,review_reference=? WHERE id=? AND reviewed_at IS NULL",auth.getName(),required(r.reference(),500),id)!=1)throw conflict("template_not_available_for_review");
  return Map.of("status","REVIEW_RECORDED");
 }
 @GetMapping @PreAuthorize("hasRole('SUPER_ADMIN')")
 public List<Map<String,Object>> list(){return db.queryForList(METADATA+" ORDER BY g.id DESC LIMIT 200");}
 public record Issue(long onboardingId,long templateId,String companyName,String companyAddress,String companySigner,String operatorSigner,
  String jurisdiction,String instrumentType,LocalDate effectiveFrom,LocalDate effectiveTo,BigDecimal platformCommission,BigDecimal spaceCommission,String settlementCycle){}
 @PostMapping @PreAuthorize("hasRole('SUPER_ADMIN')") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> issue(@RequestBody Issue r,Authentication auth){
  var a=onboarding(r.onboardingId());if(!"SUBMITTED".equals(a.get("status")))throw conflict("application_must_be_submitted");
  if(a.get("terms_id")!=null)throw conflict("agreement_already_signed_online");
  if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM operator_agreement WHERE onboarding_id=? AND state IN ('ISSUED','EXECUTION_RECORDED'))",Boolean.class,r.onboardingId())))throw conflict("current_agreement_exists");
  var templates=db.queryForList("SELECT * FROM agreement_template WHERE id=? AND reviewed_at IS NOT NULL",r.templateId());
  if(templates.size()!=1)throw conflict("template_review_required");
  if(r.instrumentType()==null||!Set.of("OPERATING_SERVICES","SPACE_RIGHTS","OTHER").contains(r.instrumentType())||r.effectiveFrom()==null||r.effectiveTo()==null||r.effectiveTo().isBefore(r.effectiveFrom()))throw bad("invalid_agreement_term");
  OperatingModelController.validate(new OperatingModelController.ModelRequest("OPERATOR_MANAGED",1L,r.platformCommission(),r.spaceCommission(),r.settlementCycle(),null));
  String company=required(r.companyName(),200),address=required(r.companyAddress(),1000),companySigner=required(r.companySigner(),160),operatorSigner=required(r.operatorSigner(),160),jurisdiction=required(r.jurisdiction(),160);
  int revision=db.queryForObject("SELECT coalesce(max(revision),0)+1 FROM operator_agreement WHERE onboarding_id=?",Integer.class,r.onboardingId());
  Long id=db.queryForObject("SELECT nextval(pg_get_serial_sequence('operator_agreement','id'))",Long.class);
  var t=templates.get(0);
  String loc=db.queryForObject("SELECT name FROM locations WHERE id=?",String.class,((Number)a.get("location_id")).longValue());
  String terms=(String)t.get("terms");
  // The chosen director's own signature, only where their name is the one on this agreement. Agreements that give rights to space are signed on paper.
  var director="OPERATING_SERVICES".equals(r.instrumentType())?this.company.chosen():null;
  var signer=director!=null&&director.name().equalsIgnoreCase(companySigner)?director:null;
  String document="FOOD COURT AGREEMENT\nReference: "+reference(id)+" | Revision "+revision+"\nTemplate: "+t.get("title")+" / "+t.get("version")+"\n\n"
   +"Company: "+company+"\nRegistered address: "+address+"\nAuthorized representative: "+companySigner+"\n\nOperator: "+a.get("legal_name")+"\nBusiness address: "+a.get("business_address")+"\nAuthorized representative: "+operatorSigner+"\nFood court: "+loc+"\nInstrument classification: "+r.instrumentType()+"\nJurisdiction: "+jurisdiction+"\nTerm: "+r.effectiveFrom()+" to "+r.effectiveTo()+"\nPlatform commission: "+r.platformCommission().toPlainString()+"%\nSpace commission: "+r.spaceCommission().toPlainString()+"%\nSettlement cycle: "+r.settlementCycle()+"\n\n"+t.get("body")+"\n\nTERMS AND CONDITIONS\n"+terms+"\n\nEXECUTION\n"+(signer==null?"Company authorized signature: ____________________":"\n\n\n"+SIGNED+signer.name()+", "+signer.title()+", "+LocalDate.now(java.time.ZoneId.of("Asia/Kolkata")))+"\nOperator authorized signature: ____________________\nExecution date: ____________________\n";
  byte[] pdf=pdf(document,signer==null?null:signer.picture());
  db.update("""
   INSERT INTO operator_agreement(id,onboarding_id,template_id,revision,state,company_name,company_address,company_signer,operator_signer,jurisdiction,instrument_type,effective_from,effective_to,platform_commission,space_commission,settlement_cycle,document_text,terms_text,unsigned_pdf,unsigned_hash,created_by)
   VALUES(?,?,?,?,'ISSUED',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
   """,id,r.onboardingId(),r.templateId(),revision,company,address,companySigner,operatorSigner,jurisdiction,r.instrumentType(),r.effectiveFrom(),r.effectiveTo(),r.platformCommission(),r.spaceCommission(),r.settlementCycle(),document,terms,pdf,hash(pdf),auth.getName());
  db.update("UPDATE operator_onboarding SET agreement_required=true WHERE id=?",r.onboardingId());
  audit(id,"ISSUED",auth.getName(),hash(pdf));return Map.of("id",id,"reference",reference(id));
 }
 // PDFBox standard fonts support Latin-script agreement text. Refuse unsupported glyphs rather than silently altering legal language.
 private static final String SIGNED="Company authorized signature: ";
 static byte[] pdf(String text){return pdf(text,null);}
 /** The picture stands on the line that names who signed for the company, in the empty lines above it. */
 static byte[] pdf(String text,byte[] signature){
  try(PDDocument doc=new PDDocument();ByteArrayOutputStream out=new ByteArrayOutputStream()){
   var font=new PDType1Font(Standard14Fonts.FontName.HELVETICA);
   List<String> lines=new ArrayList<>();
   for(String line:text.split("\\R",-1)){
    String rest=line.replace("\t","    ");
    while(!rest.isEmpty()&&font.getStringWidth(rest)*11/1000>500){
     int n=rest.length();while(n>1&&font.getStringWidth(rest.substring(0,n))*11/1000>500)n--;
     int space=rest.lastIndexOf(' ',n-1);if(space>0)n=space;
     lines.add(rest.substring(0,n));rest=rest.substring(n).stripLeading();
    }
    lines.add(rest);
   }
   int signed=signature==null?-1:lastSigned(lines);
   if(signed>=0){while(signed%47<4){lines.add(signed-3,"");signed++;}} // Keeps the signature and its line on one page.
   for(int offset=0;offset<lines.size();offset+=47){
    PDPage page=new PDPage(PDRectangle.A4);doc.addPage(page);
    try(PDPageContentStream cs=new PDPageContentStream(doc,page)){
     cs.beginText();cs.setFont(font,11);cs.setLeading(15);cs.newLineAtOffset(46,790);
     for(int i=offset;i<Math.min(offset+47,lines.size());i++){cs.showText(lines.get(i));cs.newLine();}
     cs.endText();
     if(signed>=offset&&signed<offset+47){
      var picture=org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject.createFromByteArray(doc,signature,"signature");
      float scale=Math.min(150f/picture.getWidth(),42f/picture.getHeight());
      cs.drawImage(picture,46,790-15*(signed-offset)+13,picture.getWidth()*scale,picture.getHeight()*scale);
     }
     cs.beginText();cs.setFont(font,9);cs.newLineAtOffset(46,45);cs.showText("Bro & Bro | Agreement document | Page "+(offset/47+1));cs.endText();
    }
   }
   doc.save(out);return out.toByteArray();
  }catch(IllegalArgumentException e){throw bad("unsupported_pdf_character_use_latin_script");}catch(IOException e){throw new IllegalStateException("agreement_pdf_generation_failed",e);}
 }
 private static int lastSigned(List<String> lines){for(int i=lines.size()-1;i>=3;i--)if(lines.get(i).startsWith(SIGNED))return i;return -1;}
 @PostMapping("/{id}/signing-link") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public Map<String,Object> signingLink(@PathVariable long id,Authentication auth){
  var g=agreement(id);var a=onboarding(((Number)g.get("onboarding_id")).longValue());
  if(!"SUBMITTED".equals(a.get("status"))||!"ISSUED".equals(agreement(id).get("state")))throw conflict("agreement_not_awaiting_signature");
  String token=OperatorOnboardingController.issueToken();
  if(db.update("""
    INSERT INTO operator_agreement_signing_request(agreement_id,token_hash,expires_at)
    VALUES(?,?,now()+interval '7 days')
    ON CONFLICT(agreement_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at
    WHERE operator_agreement_signing_request.returned_at IS NULL
    """,id,OperatorOnboardingController.digest(token))!=1)throw conflict("signed_copy_already_returned");
  audit(id,"SIGNING_LINK_ISSUED",auth.getName(),null);return Map.of("id",id,"token",token);
 }
 @GetMapping("/{id}/returned-pdf") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public ResponseEntity<byte[]> returnedPdf(@PathVariable long id,Authentication auth){
  var rows=db.queryForList("SELECT returned_pdf FROM operator_agreement_signing_request WHERE agreement_id=? AND returned_at IS NOT NULL",id);
  if(rows.size()!=1)throw missing();
  audit(id,"RETURNED_PDF_DOWNLOADED",auth.getName(),null);
  return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore())
   .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\""+reference(id)+"-operator-returned.pdf\"")
   .header("X-Content-Type-Options","nosniff").body((byte[])rows.get(0).get("returned_pdf"));
 }
 @PostMapping(value="/{id}/execution",consumes=MediaType.MULTIPART_FORM_DATA_VALUE) @PreAuthorize("hasRole('SUPER_ADMIN')")
 public Map<String,Object> execution(@PathVariable long id,@RequestParam MultipartFile document,@RequestParam String method,@RequestParam String authorityReference,@RequestParam String stampReference,@RequestParam String registrationReference,@RequestParam String executionReference,@RequestParam boolean confirmed,Authentication auth) throws IOException {
  var original=agreement(id);var a=onboarding(((Number)original.get("onboarding_id")).longValue());var g=agreement(id);
  if(!"SUBMITTED".equals(a.get("status"))||!"ISSUED".equals(g.get("state")))throw conflict("agreement_not_awaiting_execution");
  if(!confirmed||!Set.of("EXTERNAL_WET_INK","EXTERNAL_ESIGN").contains(method))throw bad("execution_verification_required");
  if("EXTERNAL_ESIGN".equals(method)&&!"OPERATING_SERVICES".equals(g.get("instrument_type")))throw bad("external_physical_execution_review_required");
  if(document.isEmpty()||document.getSize()>8*1024*1024)throw bad("pdf_size_invalid");
  byte[] bytes=document.getBytes();
  try(PDDocument pdf=Loader.loadPDF(bytes)){if(pdf.isEncrypted()||pdf.getNumberOfPages()<1||pdf.getNumberOfPages()>250)throw bad("invalid_executed_pdf");}
  catch(IOException e){throw bad("invalid_executed_pdf");}
  String digest=hash(bytes);if(digest.equals(g.get("unsigned_hash")))throw bad("unsigned_document_cannot_be_execution_evidence");
  int changed=db.update("""
   UPDATE operator_agreement SET state='EXECUTION_RECORDED',executed_pdf=?,executed_hash=?,execution_method=?,authority_reference=?,stamp_reference=?,registration_reference=?,execution_reference=?,executed_recorded_by=?,executed_recorded_at=now()
   WHERE id=? AND state='ISSUED'
   """,bytes,digest,method,required(authorityReference,500),required(stampReference,500),required(registrationReference,500),required(executionReference,500),auth.getName(),id);
  if(changed!=1)throw conflict("agreement_already_changed");
  db.update("UPDATE operator_agreement_signing_request SET token_hash=NULL WHERE agreement_id=?",id);
  audit(id,"EXTERNAL_EXECUTION_RECORDED",auth.getName(),digest);return Map.of("state","EXECUTION_RECORDED","hash",digest);
 }
 @PostMapping("/{id}/cancel") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public Map<String,Object> cancel(@PathVariable long id,@RequestBody Review r,Authentication auth){
  var g=agreement(id);var a=onboarding(((Number)g.get("onboarding_id")).longValue());
  if(!"SUBMITTED".equals(a.get("status"))||!r.confirmed()||db.update("UPDATE operator_agreement SET state='CANCELLED' WHERE id=? AND state='ISSUED'",id)!=1)throw conflict("only_unsigned_issued_agreements_can_be_cancelled");
  db.update("UPDATE operator_agreement_signing_request SET token_hash=NULL WHERE agreement_id=?",id);
  audit(id,"CANCELLED",auth.getName(),required(r.reference(),500));return Map.of("state","CANCELLED");
 }
 @GetMapping("/mine") @PreAuthorize("hasRole('ADMIN')")
 public List<Map<String,Object>> mine(Authentication auth,@RequestParam Long locationId){
  return db.queryForList(METADATA+"""
   JOIN users u ON u.phone=? AND u.active AND NOT u.must_change_password
   JOIN user_location_access la ON la.user_id=u.id AND la.location_id=a.location_id AND la.role='ADMIN' AND la.active
   JOIN food_court_operator_user ou ON ou.user_id=u.id AND ou.operator_id=a.operator_id AND ou.active
   WHERE a.location_id=? AND a.status='ACTIVE' AND g.state='EXECUTION_RECORDED'
   AND a.operator_id=(SELECT r.operator_id FROM location_operating_model_revision r WHERE r.location_id=a.location_id ORDER BY r.id DESC LIMIT 1)
   ORDER BY g.id DESC
   """,auth.getName(),locationId);
 }
 @GetMapping("/{id}/pdf") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public ResponseEntity<byte[]> download(@PathVariable long id,@RequestParam(defaultValue="false") boolean executed,Authentication auth){
  var g=agreement(id);byte[] data=(byte[])g.get(executed?"executed_pdf":"unsigned_pdf");if(data==null)throw missing();
  audit(id,"DOCUMENT_DOWNLOADED",auth.getName(),executed?"EXECUTED":"ISSUED");return pdfResponse(id,executed,data);
 }
 @GetMapping("/mine/{id}/pdf") @PreAuthorize("hasRole('ADMIN')")
 public ResponseEntity<byte[]> downloadMine(@PathVariable long id,@RequestParam Long locationId,Authentication auth){
  if(mine(auth,locationId).stream().noneMatch(x->((Number)x.get("id")).longValue()==id))throw missing();
  var g=agreement(id);audit(id,"DOCUMENT_DOWNLOADED",auth.getName(),"EXECUTED");return pdfResponse(id,true,(byte[])g.get("executed_pdf"));
 }
 static ResponseEntity<byte[]> pdfResponse(long id,boolean executed,byte[] bytes){return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore()).header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\""+reference(id)+(executed?"-executed":"-issued")+".pdf\"").header("X-Content-Type-Options","nosniff").body(bytes);}
 @GetMapping("/{id}/audit") @PreAuthorize("hasRole('SUPER_ADMIN')")
 public List<Map<String,Object>> history(@PathVariable long id){agreement(id);return db.queryForList("SELECT event,actor,detail,created_at AS \"createdAt\" FROM operator_agreement_audit WHERE agreement_id=? ORDER BY id DESC",id);}
}
