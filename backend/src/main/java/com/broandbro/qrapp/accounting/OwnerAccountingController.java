package com.broandbro.qrapp.accounting;

import com.broandbro.qrapp.controller.LocationOperatingExpenseController;
import com.broandbro.qrapp.time.BusinessTime;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.io.IOException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/** All-location owner evidence register; never reclassifies legacy operator sales or posts tax payments. */
@RestController
@RequestMapping("/api/admin/owner-accounting")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class OwnerAccountingController {
    private final JdbcTemplate db;
    public OwnerAccountingController(JdbcTemplate db){this.db=db;}
    private static final Set<String> CATEGORIES=Set.of("TECHNOLOGY","MARKETING","PROFESSIONAL","RENT","PAYROLL","UTILITIES","BANK","EQUIPMENT","OTHER");
    private static final Set<String> TREATMENTS=Set.of("OPERATING","CAPITAL","INVENTORY","NON_DEDUCTIBLE","REVIEW_REQUIRED");
    private static final BigDecimal MAX=new BigDecimal("999999999999.99");
    private Long owner(Authentication auth){
        if(auth==null) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var ids=db.queryForList("SELECT id FROM users WHERE phone=? AND active AND NOT must_change_password AND (role='SUPER_ADMIN' OR is_super_user)",Long.class,auth.getName());
        if(ids.size()!=1)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return ids.get(0);
    }
    private static String required(String value,int max){
        if(value==null||value.isBlank()||value.trim().length()>max)throw bad("invalid_accounting_text");
        return value.trim();
    }
    private static ResponseStatusException bad(String text){return new ResponseStatusException(HttpStatus.BAD_REQUEST,text);}
    private static void amount(BigDecimal n){if(n==null||n.signum()<=0||n.scale()>2||n.compareTo(MAX)>0)throw bad("invalid_amount");}

    @GetMapping("/overview")
    @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Map<String,Object> overview(Authentication auth,@RequestParam LocalDate from,@RequestParam LocalDate to){
        owner(auth);
        LocationOperatingExpenseController.validateRange(from,to);
        if(to.isAfter(BusinessTime.today()))throw bad("future_period");
        // Gross invoice register, not recognized net sales or GST payable. Keep historical models visible.
        var invoices=db.queryForList("""
           SELECT coalesce(r.operating_model,'UNCLASSIFIED') AS "model",count(*) AS "count",
             coalesce(sum(i.taxable_amount),0) AS "taxableAmount",coalesce(sum(i.total_tax),0) AS "recordedGst"
           FROM invoice i LEFT JOIN operating_order_attribution a ON a.order_id=i.order_id
           LEFT JOIN location_operating_model_revision r ON r.id=a.revision_id
           WHERE i.invoice_date>=? AND i.invoice_date<? GROUP BY coalesce(r.operating_model,'UNCLASSIFIED')
           """,from,to.plusDays(1));
        var expenses=db.queryForList("""
           SELECT category,CASE WHEN operator_id IS NULL THEN 'COMPANY' ELSE 'OPERATOR_REVIEW' END AS "scope",
             count(*) AS "count",sum(amount) AS amount
           FROM food_court_operating_expense WHERE expense_date BETWEEN ? AND ? AND voided_at IS NULL
           GROUP BY category,operator_id IS NULL ORDER BY scope,category
           """,from,to);
        var central=db.queryForList("""
           SELECT e.category,coalesce(r.treatment,'REVIEW_REQUIRED') AS treatment, count(*) AS "count",sum(e.amount) AS amount
           FROM owner_accounting_expense e LEFT JOIN LATERAL
             (SELECT treatment FROM owner_accounting_expense_review WHERE expense_id=e.id ORDER BY id DESC LIMIT 1) r ON true
           WHERE e.expense_date BETWEEN ? AND ? AND e.voided_at IS NULL GROUP BY e.category,coalesce(r.treatment,'REVIEW_REQUIRED')
           ORDER BY e.category,treatment
           """,from,to);
        var pending=db.queryForMap("""
           SELECT count(*) AS "count",coalesce(sum(total_amount),0) AS "knownAmount",
             count(*) FILTER (WHERE total_amount IS NULL) AS "unknownAmount"
           FROM expense_bill WHERE status IN ('READING','REVIEW','FAILED')
             AND coalesce(bill_date,(uploaded_at AT TIME ZONE 'Asia/Kolkata')::date) BETWEEN ? AND ?
           """,from,to);
        var reviews=db.queryForList("""
           SELECT DISTINCT ON (r.location_id,r.operator_id,r.period_from,r.period_to)
             r.id,l.name AS "locationName",r.operator_id AS "operatorId",r.period_from AS "from",r.period_to AS "to",
             r.net_sales AS "netSales",r.profit
           FROM location_financial_review r JOIN locations l ON l.id=r.location_id
           WHERE r.period_from>=? AND r.period_to<=?
           ORDER BY r.location_id,r.operator_id,r.period_from,r.period_to,r.id DESC
           LIMIT 201
           """,from,to);
        // Actual paid-to-bank settlement evidence. Same fee formula as the settlements module.
        var gateway=db.queryForMap("""
           SELECT coalesce(sum(l.amount-l.credit-l.tax) FILTER(WHERE l.type='payment' AND s.lines_complete AND s.status='processed'),0) AS "charges",
             coalesce(sum(l.tax) FILTER(WHERE l.type='payment' AND s.lines_complete AND s.status='processed'),0) AS "chargesGst",
             count(DISTINCT s.id) FILTER(WHERE NOT s.lines_complete) AS "incompleteSettlements"
           FROM razorpay_settlement s LEFT JOIN razorpay_settlement_line l ON l.settlement_id=s.id
           WHERE (s.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ? AND ?
           """,from,to);
        // Latest reviewed version per employee/location/owner/month; full months only, no duplicate snapshots.
        var payroll=db.queryForList("""
           WITH latest AS (
             SELECT DISTINCT ON (location_id,operator_id,user_id,pay_month) operator_id,gross,net
             FROM location_staff_payroll_review WHERE pay_month>=? AND (pay_month+interval '1 month'-interval '1 day')::date<=?
             ORDER BY location_id,operator_id,user_id,pay_month,id DESC
           )
           SELECT CASE WHEN operator_id IS NULL THEN 'COMPANY' ELSE 'OPERATOR_REVIEW' END AS "scope",
             count(*) AS "count",coalesce(sum(gross),0) AS gross,coalesce(sum(net),0) AS net
           FROM latest GROUP BY operator_id IS NULL
           """,from,to);
        return Map.of("invoices",invoices,"locationExpenses",expenses,"centralExpenses",central,
            "pendingBills",pending,"reviewedCloses",reviews.size()>200?reviews.subList(0,200):reviews,
            "reviewsTruncated",reviews.size()>200,"gatewayEvidence",gateway,"payrollEvidence",payroll);
    }

    @GetMapping("/ledger")
    @Transactional(readOnly=true)
    public Map<String,Object> ledger(Authentication auth,@RequestParam LocalDate from,@RequestParam LocalDate to,
           @RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="ALL") String scope,
           @RequestParam(defaultValue="") String q){
        owner(auth);LocationOperatingExpenseController.validateRange(from,to);
        if(offset<0||offset>100000||!Set.of("ALL","COMPANY","OPERATOR_REVIEW","CENTRAL").contains(scope)||q.length()>120)throw bad("invalid_filter");
        var rows=db.queryForList("""
           WITH all_rows AS (
             SELECT e.id,'LOCATION' AS source,e.expense_date AS "expenseDate",e.category,e.amount,e.description AS purpose,
               l.name AS "locationName",e.location_id AS "locationId",b.vendor_name AS payee,b.bill_number AS reference,b.id AS "billId",
               CASE WHEN e.operator_id IS NULL THEN 'COMPANY' ELSE 'OPERATOR_REVIEW' END AS scope,
               'REVIEW_REQUIRED' AS treatment,false AS attachment,e.voided_at IS NOT NULL AS voided
             FROM food_court_operating_expense e JOIN locations l ON l.id=e.location_id
             LEFT JOIN expense_bill b ON b.expense_id=e.id WHERE e.expense_date BETWEEN ? AND ?
             UNION ALL
             SELECT e.id,'CENTRAL',e.expense_date,e.category,e.amount,e.purpose,'Head office',NULL::bigint,e.payee,e.reference,NULL::bigint,
               'CENTRAL',coalesce(r.treatment,'REVIEW_REQUIRED'),e.attachment_bytes IS NOT NULL,e.voided_at IS NOT NULL
             FROM owner_accounting_expense e LEFT JOIN LATERAL
               (SELECT treatment FROM owner_accounting_expense_review WHERE expense_id=e.id ORDER BY id DESC LIMIT 1) r ON true
             WHERE e.expense_date BETWEEN ? AND ?
           )
           SELECT * FROM all_rows WHERE (?='ALL' OR scope=?)
            AND position(lower(?) IN lower(concat_ws(' ',purpose,payee,reference,category,"locationName")))>0
           ORDER BY "expenseDate" DESC,source,id DESC LIMIT 51 OFFSET ?
           """,from,to,from,to,scope,scope,q.trim(),offset);
        return Map.of("rows",rows.size()>50?rows.subList(0,50):rows,"more",rows.size()>50);
    }

    record Evidence(String treatment,String evidence){}
    record VoidRequest(String reason){}
    @PostMapping(value="/central",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String,Object> add(Authentication auth,@RequestParam LocalDate expenseDate,
        @RequestParam String payee,@RequestParam String reference,@RequestParam String category,
        @RequestParam BigDecimal amount,@RequestParam String purpose,@RequestParam boolean centralOnly,
        @RequestParam(required=false) MultipartFile file) throws IOException {
        Long actor=owner(auth);amount(amount);
        if(!centralOnly||expenseDate==null||expenseDate.isAfter(BusinessTime.today())||!CATEGORIES.contains(category))throw bad("invalid_central_expense");
        payee=required(payee,160);reference=required(reference,160);purpose=required(purpose,500);
        if(db.queryForObject("SELECT count(*) FROM expense_bill WHERE status NOT IN ('VOIDED','DISCARDED') AND lower(trim(vendor_name))=lower(?) AND lower(trim(bill_number))=lower(?)",Long.class,payee,reference)>0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"existing_location_bill");
        byte[] bytes=null;String name=null,type=null,hash=null;
        if(file!=null&&!file.isEmpty()){
            if(file.getSize()>8*1024*1024)throw bad("attachment_too_large");
            bytes=file.getBytes();type=attachmentType(bytes);
            name=required(file.getOriginalFilename(),160).replaceAll("[\\\\/\\r\\n]","_");
            try{hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}
            catch(NoSuchAlgorithmException ex){throw new IllegalStateException(ex);}
            if(db.queryForObject("SELECT count(*) FROM expense_bill WHERE file_hash=? AND status NOT IN ('VOIDED','DISCARDED')",Long.class,hash)>0)
                throw new ResponseStatusException(HttpStatus.CONFLICT,"existing_location_bill");
        }
        try{
            Long id=db.queryForObject("""
              INSERT INTO owner_accounting_expense(expense_date,payee,reference,category,amount,purpose,
              attachment_name,attachment_type,attachment_bytes,attachment_hash,created_by)
              VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id
              """,Long.class,expenseDate,payee,reference,category,amount,purpose,name,type,bytes,hash,actor);
            return Map.of("id",id);
        }catch(DuplicateKeyException ex){throw new ResponseStatusException(HttpStatus.CONFLICT,"duplicate_central_expense");}
    }
    static String attachmentType(byte[] b){
        if(b.length>=5&&b[0]=='%'&&b[1]=='P'&&b[2]=='D'&&b[3]=='F'&&b[4]=='-')return "application/pdf";
        if(b.length>=3&&(b[0]&255)==255&&(b[1]&255)==216&&(b[2]&255)==255)return "image/jpeg";
        if(b.length>=8&&(b[0]&255)==137&&b[1]=='P'&&b[2]=='N'&&b[3]=='G'&&b[4]==13&&b[5]==10&&b[6]==26&&b[7]==10)return "image/png";
        if(b.length>=12&&b[0]=='R'&&b[1]=='I'&&b[2]=='F'&&b[3]=='F'&&b[8]=='W'&&b[9]=='E'&&b[10]=='B'&&b[11]=='P')return "image/webp";
        throw bad("unsupported_attachment");
    }
    @GetMapping("/central/{id}/attachment")
    public ResponseEntity<byte[]> attachment(Authentication auth,@PathVariable long id){
        owner(auth);
        var rows=db.queryForList("SELECT attachment_name,attachment_type,attachment_bytes FROM owner_accounting_expense WHERE id=? AND attachment_bytes IS NOT NULL",id);
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var r=rows.get(0);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType((String)r.get("attachment_type")))
            .header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename((String)r.get("attachment_name"),java.nio.charset.StandardCharsets.UTF_8).build().toString())
            .header("X-Content-Type-Options","nosniff").cacheControl(CacheControl.noStore()).body((byte[])r.get("attachment_bytes"));
    }
    @PostMapping("/central/{id}/review")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public void review(Authentication auth,@PathVariable long id,@RequestBody Evidence body){
        Long actor=owner(auth);if(body==null||body.treatment()==null||!TREATMENTS.contains(body.treatment()))throw bad("invalid_treatment");
        if(db.queryForList("SELECT id FROM owner_accounting_expense WHERE id=? AND voided_at IS NULL FOR UPDATE",id).isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        db.update("INSERT INTO owner_accounting_expense_review(expense_id,treatment,evidence,reviewed_by) VALUES(?,?,?,?)",
            id,body.treatment(),required(body.evidence(),500),actor);
    }
    @PostMapping("/central/{id}/void")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void voidExpense(Authentication auth,@PathVariable long id,@RequestBody VoidRequest body){
        Long actor=owner(auth);
        if(body==null)throw bad("void_reason_required");
        if(db.update("UPDATE owner_accounting_expense SET voided_at=now(),voided_by=?,void_reason=? WHERE id=? AND voided_at IS NULL",
            actor,required(body.reason(),240),id)!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
    record EstimateRequest(LlpTaxEstimate.Input input,String evidence){}
    private static LlpTaxEstimate.Result calculate(LlpTaxEstimate.Input input){
        try{return LlpTaxEstimate.calculate(input);}catch(IllegalArgumentException e){throw bad(e.getMessage());}
    }
    @PostMapping("/tax/calculate")
    public LlpTaxEstimate.Result calculate(Authentication auth,@RequestBody LlpTaxEstimate.Input input){owner(auth);return calculate(input);}
    @PostMapping("/tax/estimates")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String,Object> saveEstimate(Authentication auth,@RequestBody EstimateRequest request){
        Long actor=owner(auth);
        if(request==null)throw bad("estimate_required");
        var input=request.input();var r=calculate(input);
        Long id=db.queryForObject("""
          INSERT INTO owner_income_tax_estimate(tax_year,book_profit,add_back,deduction,advance_paid,taxable_profit,estimated_tax,evidence,created_by)
          VALUES(?,?,?,?,?,?,?,?,?) RETURNING id
          """,Long.class,input.taxYear(),input.bookProfit(),input.addBack(),input.deduction(),input.advancePaid(),r.taxableProfit(),
          r.estimatedTax(),required(request.evidence(),500),actor);
        return Map.of("id",id,"result",r);
    }
    @GetMapping("/tax/estimates")
    public List<Map<String,Object>> estimates(Authentication auth,@RequestParam int taxYear){
        owner(auth);
        if(taxYear!=2025&&taxYear!=2026)throw bad("unsupported_tax_year");
        return db.queryForList("""
           SELECT id,tax_year AS "taxYear",book_profit AS "bookProfit",add_back AS "addBack",deduction,
             advance_paid AS "advancePaid",taxable_profit AS "taxableProfit",estimated_tax AS "estimatedTax",evidence,created_at AS "createdAt"
           FROM owner_income_tax_estimate WHERE tax_year=? ORDER BY id DESC LIMIT 100
           """,taxYear);
    }
}
