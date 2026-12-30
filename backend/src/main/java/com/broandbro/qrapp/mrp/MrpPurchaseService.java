package com.broandbro.qrapp.mrp;

import com.broandbro.qrapp.dto.ProductInventoryMovementRequest;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.expensebill.BillFile;
import com.broandbro.qrapp.service.ProductCatalogService;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.time.BusinessTime;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class MrpPurchaseService {
    private final JdbcTemplate db;
    private final UserService users;
    private final LocationAccessService access;
    private final ProductCatalogService catalog;
    public record Line(Long productId, String batchCode, LocalDate expiryDate, Long quantity,
                       BigDecimal grossCost, BigDecimal inputTax, String hsn, BigDecimal gstRate) {}
    public record Receipt(String supplier, String supplierGstin, String buyerGstin, String invoiceNumber,
                          LocalDate invoiceDate, BigDecimal invoiceTotal, List<Line> lines,
                          BigDecimal otherAmount, BigDecimal otherTax, Boolean alreadyOnShelf) {}
    public record ProductGst(List<Long> productIds, Long taxProfileId, String hsnSac) {}
    static final String RATES="('GST_0','GST_5_INTRA','GST_18_INTRA','GST_40_INTRA')";
    private static BigDecimal orZero(BigDecimal n){return n==null?BigDecimal.ZERO:n;}
    private static ResponseStatusException conflict(String code){return new ResponseStatusException(HttpStatus.CONFLICT,code);}
    public record Review(String status, String evidence) {}
    public record Terms(LocalDate effectiveDate, BigDecimal operatorPct, BigDecimal venuePct, BigDecimal platformPct, String reference) {}
    static ResponseStatusException bad(String code) { return new ResponseStatusException(HttpStatus.BAD_REQUEST,code); }
    User actor(Authentication auth, Long location) {
        User user=users.findByPhone(auth.getName()).orElseThrow();
        access.requireNonKitchenAdmin(user,location);
        access.requireLocationAccess(user,location);
        return user;
    }
    static String required(String s,int max) {
        if(s==null||s.isBlank()||s.trim().length()>max)throw bad("invalid_required_field");
        return s.trim();
    }
    static String gstin(String s) {
        if(s==null||s.isBlank())return null;
        String v=s.trim().toUpperCase(Locale.ROOT);
        if(!v.matches("[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]"))throw bad("invalid_gstin");
        return v;
    }
    private static String hsn(Line l){return l.hsn()==null?"":l.hsn().trim();}
    static BigDecimal amount(BigDecimal n, boolean positive) {
        if(n==null||n.signum()<0||(positive&&n.signum()==0)||n.stripTrailingZeros().scale()>2||n.compareTo(new BigDecimal("999999999999.99"))>0)throw bad("invalid_amount");
        return n.setScale(2);
    }
    static void validate(Receipt r) {
        if(r==null||r.invoiceDate()==null||r.invoiceDate().isAfter(BusinessTime.today())||r.lines()==null||r.lines().isEmpty()||r.lines().size()>100)throw bad("invalid_purchase");
        required(r.supplier(),120); required(r.invoiceNumber(),80); gstin(r.supplierGstin()); gstin(r.buyerGstin());
        BigDecimal total=BigDecimal.ZERO;
        for(Line l:r.lines()) {
            if(l==null||l.productId()==null||l.quantity()==null||l.quantity()<=0||l.quantity()>1000000||l.expiryDate()!=null&&l.expiryDate().isBefore(BusinessTime.today()))throw bad("invalid_purchase_line");
            if(l.batchCode()!=null&&l.batchCode().trim().length()>80)throw bad("invalid_purchase_line");
            BigDecimal gross=amount(l.grossCost(),true), tax=amount(l.inputTax(),false);
            // A small supplier's bill without GST has no HSN either.
            if(!(tax.signum()==0&&hsn(l).isEmpty())&&!hsn(l).matches("[0-9]{4,8}"))throw bad("invalid_hsn");
            if(tax.compareTo(gross)>=0)throw bad("tax_exceeds_cost");
            total=total.add(gross);
        }
        BigDecimal other=amount(orZero(r.otherAmount()),false);
        if(amount(orZero(r.otherTax()),false).compareTo(other)>0)throw bad("tax_exceeds_cost");
        // Bills are rounded to the nearest rupee.
        if(total.add(other).subtract(amount(r.invoiceTotal(),true)).abs().compareTo(BigDecimal.ONE)>0)throw bad("invoice_total_mismatch");
    }
    @Transactional
    @CacheEvict(cacheNames={"menu","menuRecommended"},allEntries=true)
    public Map<String,Object> receive(Authentication auth,Long location,Receipt r,BillFile file) {
        User user=actor(auth,location);validate(r);
        String supplierGstin=gstin(r.supplierGstin()),buyerGstin=gstin(r.buyerGstin());
        boolean shelf=Boolean.TRUE.equals(r.alreadyOnShelf());
        String refusal=creditRefusal(location,supplierGstin,buyerGstin);
        Long id;
        try {
            id=db.queryForObject("""
                INSERT INTO mrp_purchase_receipt(location_id,supplier,supplier_gstin,buyer_gstin,invoice_number,invoice_date,invoice_total,file_name,file_type,file_bytes,file_hash,created_by,
                  other_amount,other_tax,added_stock)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id
                """,Long.class,location,required(r.supplier(),120),supplierGstin,buyerGstin,required(r.invoiceNumber(),80),r.invoiceDate(),r.invoiceTotal(),
                file==null?null:file.name(),file==null?null:file.contentType(),file==null?null:file.bytes(),file==null?null:file.hash(),user.getId(),
                orZero(r.otherAmount()),orZero(r.otherTax()),!shelf);
        } catch(DuplicateKeyException ex) {throw conflict("purchase_already_recorded");}
        // Deterministic lock order across multi-product receipts.
        for(Line l:r.lines().stream().sorted(Comparator.comparing(Line::productId)).toList()) {
            var assignment=db.queryForList("SELECT id FROM location_product WHERE location_id=? AND product_id=?",Long.class,location,l.productId());
            if(assignment.size()!=1)throw bad("product_not_assigned_to_location");
            BigDecimal usable=refusal==null?l.inputTax():BigDecimal.ZERO;
            catalog.applyPurchase(l.productId(),location,l.grossCost().subtract(usable).divide(BigDecimal.valueOf(l.quantity()),2,RoundingMode.HALF_UP),
                hsn(l).isEmpty()?null:hsn(l),l.gstRate(),auth);
            if(shelf)requireUncosted(assignment.get(0),l.quantity());
            else move(auth,location,l.productId(),"ADD_STOCK",l.quantity(),"Purchase invoice "+r.invoiceNumber().trim(),id);
            boolean none=l.inputTax().signum()==0;
            db.update("""
                INSERT INTO mrp_purchase_batch(receipt_id,location_product_id,batch_code,expiry_date,quantity,remaining,gross_cost,input_tax,hsn,itc_status,itc_evidence)
                VALUES(?,?,?,?,?,?,?,?,?,?,?)
                """,id,assignment.get(0),l.batchCode()==null||l.batchCode().isBlank()?"Not on the bill":l.batchCode().trim(),l.expiryDate(),l.quantity(),l.quantity(),l.grossCost(),l.inputTax(),hsn(l),
                none||refusal!=null?"INELIGIBLE":"PENDING",none?"No GST on this item":refusal);
        }
        return Map.of("id",id);
    }
    private void move(Authentication auth,Long location,Long product,String type,long quantity,String reason,Long id) {
        var m=new ProductInventoryMovementRequest();m.setLocationId(location);m.setMovementType(type);
        m.setQuantity(quantity);m.setReason(reason);m.setReferenceId("MRP-PURCHASE-"+id);
        catalog.recordMovement(product,m,auth);
    }
    /** For packs counted into stock before their bill was entered: gives them a cost without adding them twice. */
    private void requireUncosted(Long assignment,long quantity) {
        Long shelf=db.queryForObject("SELECT available_quantity FROM product_inventory WHERE location_product_id=? FOR UPDATE",Long.class,assignment);
        Long tracked=db.queryForObject("SELECT coalesce(sum(remaining),0) FROM mrp_purchase_batch WHERE location_product_id=?",Long.class,assignment);
        if(shelf-tracked<quantity)throw conflict("not_enough_on_shelf");
    }
    public String companyGstin() {
        return db.queryForList("SELECT gstin FROM invoice_configurations WHERE nullif(trim(gstin),'') IS NOT NULL ORDER BY id LIMIT 1",String.class)
            .stream().findFirst().map(g->g.trim().toUpperCase(Locale.ROOT)).orElse(null);
    }
    String operatingModel(Long location) {
        return db.queryForList("SELECT operating_model FROM location_operating_model_revision WHERE location_id=? ORDER BY id DESC LIMIT 1",String.class,location).stream().findFirst().orElse(null);
    }
    /** Why the GST on a bill can't be claimed, or null when it may be. An operator's own bill is the operator's claim. */
    private String creditRefusal(Long location,String supplier,String buyer) {
        if(buyer==null)return "Our GST number is not on the bill";
        if(supplier==null)return "The supplier's GST number is not on the bill";
        String company=companyGstin();
        return company==null||company.equals(buyer)||"OPERATOR_MANAGED".equals(operatingModel(location))?null:"The bill carries another buyer's GST number";
    }
    @Transactional
    @CacheEvict(cacheNames={"menu","menuRecommended"},allEntries=true)
    public void cancel(Authentication auth,Long location,Long id) {
        User user=actor(auth,location);access.requireSuperAdmin(user);
        var receipt=db.queryForList("SELECT invoice_number,added_stock,expense_id FROM mrp_purchase_receipt WHERE id=? AND location_id=? AND cancelled_at IS NULL FOR UPDATE",id,location);
        if(receipt.isEmpty())throw conflict("purchase_not_available");
        if(db.queryForObject("SELECT count(*) FROM supplier_payment_part x JOIN supplier_payment y ON y.id=x.payment_id WHERE x.receipt_id=? AND y.voided_at IS NULL",Integer.class,id)>0)throw conflict("purchase_already_paid");
        boolean added=(Boolean)receipt.get(0).get("added_stock");
        var lines=db.queryForList("""
            SELECT b.id,b.quantity,lp.product_id,lp.id AS assignment FROM mrp_purchase_batch b JOIN location_product lp ON lp.id=b.location_product_id
            WHERE b.receipt_id=? ORDER BY lp.product_id,b.id
            """,id);
        for(var l:lines) {
            // The stock row is locked first, in the same order as checkout.
            Long shelf=db.queryForObject("SELECT available_quantity FROM product_inventory WHERE location_product_id=? FOR UPDATE",Long.class,l.get("assignment"));
            long quantity=((Number)l.get("quantity")).longValue();
            if(db.update("UPDATE mrp_purchase_batch SET remaining=0 WHERE id=? AND remaining=quantity",l.get("id"))!=1||added&&shelf<quantity)throw conflict("purchase_already_used");
            if(added)move(auth,location,((Number)l.get("product_id")).longValue(),"REDUCE_STOCK",quantity,"Undo purchase invoice "+receipt.get(0).get("invoice_number"),id);
        }
        db.update("UPDATE mrp_purchase_receipt SET cancelled_at=now(),cancelled_by=? WHERE id=?",user.getId(),id);
        // The expense it was entered as goes with it.
        if(receipt.get(0).get("expense_id")!=null)db.update("UPDATE food_court_operating_expense SET voided_at=now(),voided_by=?,void_reason='The stock bill was undone' WHERE id=? AND voided_at IS NULL",user.getId(),receipt.get(0).get("expense_id"));
    }
    public record StoredFile(String name,String type,byte[] bytes) {}
    @Transactional(readOnly=true)
    public StoredFile file(Authentication auth,Long location,Long id) {
        actor(auth,location);
        return db.query("SELECT file_name,file_type,file_bytes FROM mrp_purchase_receipt WHERE id=? AND location_id=? AND file_bytes IS NOT NULL",
            (rs,n)->new StoredFile(rs.getString(1),rs.getString(2),rs.getBytes(3)),id,location).stream().findFirst()
            .orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"purchase_file_not_found"));
    }
    /** Everything the screens need to explain a location: who runs it, our GST number, the GST rates and each product's rate. */
    @Transactional(readOnly=true)
    public Map<String,Object> setup(Authentication auth,Long location) {
        actor(auth,location);
        var result=new LinkedHashMap<String,Object>();
        result.put("companyGstin",companyGstin());
        result.put("operatingModel",operatingModel(location));
        result.put("rates",db.queryForList("SELECT id,code,gst_rate AS \"rate\" FROM tax_profile WHERE code IN "+RATES+" AND active ORDER BY gst_rate"));
        // Until a rate and an HSN are saved, a product is billed at 5% and its profit can't be confirmed.
        result.put("products",db.queryForList("""
            SELECT p.id,p.name,p.brand,nullif(p.variant_identity,'DEFAULT') AS "pack",p.image_url AS "imageUrl",p.hsn_sac AS "hsnSac",
              p.tax_profile_id AS "taxProfileId",t.gst_rate AS "gstRate",lp.mrp,lp.category_name AS "categoryName",
              (t.id IS NULL OR t.code NOT IN %s OR coalesce(trim(p.hsn_sac),'')='') AS "missing"
            FROM location_product lp JOIN product_master p ON p.id=lp.product_id LEFT JOIN tax_profile t ON t.id=p.tax_profile_id
            WHERE lp.location_id=? AND p.is_active ORDER BY p.name,p.id
            """.formatted(RATES),location));
        return result;
    }
    /** One rate for one or many products, at every location. Orders already placed keep the GST they were billed with. */
    @Transactional
    @CacheEvict(cacheNames={"menu","menuRecommended"},allEntries=true)
    public void saveProductGst(Authentication auth,Long location,ProductGst request) {
        User user=actor(auth,location);access.requireSuperAdmin(user);
        if(request==null||request.productIds()==null||request.productIds().isEmpty()||request.productIds().size()>500)throw bad("choose_products");
        String hsn=request.hsnSac()==null?"":request.hsnSac().replaceAll("\\s","");
        if(!hsn.matches("[0-9]{4}([0-9]{2}){0,2}"))throw bad("invalid_hsn");
        if(request.taxProfileId()==null||db.queryForObject("SELECT count(*) FROM tax_profile WHERE id=? AND active AND code IN "+RATES,Integer.class,request.taxProfileId())!=1)throw bad("invalid_gst_rate");
        for(Long id:request.productIds().stream().sorted().distinct().toList()) {
            if(db.update("UPDATE product_master SET tax_profile_id=?,hsn_sac=?,updated_at=now() WHERE id=?",request.taxProfileId(),hsn,id)!=1)
                throw new ResponseStatusException(HttpStatus.NOT_FOUND,"product_not_found");
            db.update("UPDATE menu_item SET tax_profile_id=?,hsn_sac=? WHERE product_id=? AND product_type='RETAIL_PRODUCT'",request.taxProfileId(),hsn,id);
        }
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> purchases(Authentication auth, Long location) {
        actor(auth,location);
        return db.queryForList("""
            SELECT r.id,r.supplier,r.invoice_number AS "invoiceNumber",r.invoice_date AS "invoiceDate",r.invoice_total AS "invoiceTotal",r.file_name AS "fileName",
              r.other_amount AS "otherAmount",r.buyer_gstin AS "buyerGstin",bool_and(b.remaining=b.quantity) AS "untouched",
              coalesce(sum(b.input_tax),0)+r.other_tax AS "inputTax",coalesce(sum(b.quantity),0) AS quantity
            FROM mrp_purchase_receipt r JOIN mrp_purchase_batch b ON b.receipt_id=r.id
            WHERE r.location_id=? AND r.cancelled_at IS NULL GROUP BY r.id ORDER BY r.id DESC LIMIT 100
            """,location);
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> batches(Authentication auth, Long location) {
        actor(auth,location);
        return db.queryForList("""
            SELECT b.id,p.name,r.invoice_number AS "invoiceNumber",b.batch_code AS "batchCode",b.expiry_date AS "expiryDate",
              b.quantity,b.remaining,b.written_off AS "writtenOff",b.itc_evidence AS "itcEvidence",b.gross_cost AS "grossCost",b.input_tax AS "inputTax",b.itc_status AS "itcStatus",b.hsn,
              r.buyer_gstin AS "buyerGstin",r.supplier_gstin AS "supplierGstin"
            FROM mrp_purchase_batch b JOIN mrp_purchase_receipt r ON r.id=b.receipt_id
            JOIN location_product lp ON lp.id=b.location_product_id JOIN product_master p ON p.id=lp.product_id
            WHERE r.location_id=? AND r.cancelled_at IS NULL ORDER BY b.id DESC LIMIT 500
            """,location);
    }
    @Transactional
    public void review(Authentication auth,Long location,Long id,Review review) {
        User user=actor(auth,location);access.requireSuperAdmin(user);
        if(review==null||review.status()==null||!Set.of("ELIGIBLE","INELIGIBLE").contains(review.status()))throw bad("invalid_itc_status");
        String evidence=required(review.evidence(),200);
        var rows=db.queryForList("""
            SELECT b.itc_status,b.input_tax,r.supplier_gstin,r.buyer_gstin FROM mrp_purchase_batch b JOIN mrp_purchase_receipt r ON r.id=b.receipt_id
            WHERE r.location_id=? AND b.id=? AND r.cancelled_at IS NULL FOR UPDATE OF b
            """,location,id);
        if(rows.isEmpty()||review.status().equals(rows.get(0).get("itc_status")))throw conflict("itc_review_not_available");
        var row=rows.get(0);
        if("ELIGIBLE".equals(review.status())&&(((BigDecimal)row.get("input_tax")).signum()==0
                ||creditRefusal(location,(String)row.get("supplier_gstin"),(String)row.get("buyer_gstin"))!=null))throw conflict("bill_not_claimable");
        db.update("UPDATE mrp_purchase_batch SET itc_status=?,itc_evidence=?,itc_reviewed_by=?,itc_reviewed_at=now() WHERE id=?",review.status(),evidence,user.getId(),id);
        db.update("INSERT INTO mrp_itc_review(batch_id,old_status,new_status,evidence,reviewed_by) VALUES(?,?,?,?,?)",id,row.get("itc_status"),review.status(),evidence,user.getId());
    }
    @Transactional
    public void saveTerms(Authentication auth,Long location,Terms terms) {
        User user=actor(auth,location);access.requireSuperAdmin(user);
        if(terms==null||terms.effectiveDate()==null||!terms.effectiveDate().isAfter(BusinessTime.today()))throw bad("future_effective_date_required");
        BigDecimal op=amount(terms.operatorPct(),false),venue=amount(terms.venuePct(),false),platform=amount(terms.platformPct(),false);
        if(op.add(venue).add(platform).compareTo(BigDecimal.valueOf(100))!=0)throw bad("shares_must_total_100");
        try {db.update("""
            INSERT INTO mrp_margin_terms(location_id,effective_date,operator_pct,venue_pct,platform_pct,reference,created_by) VALUES(?,?,?,?,?,?,?)
            """,location,terms.effectiveDate(),op,venue,platform,required(terms.reference(),200),user.getId());}
        catch(DuplicateKeyException e){throw new ResponseStatusException(HttpStatus.CONFLICT,"terms_date_already_exists");}
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> terms(Authentication auth,Long location) {
        actor(auth,location);return db.queryForList("""
            SELECT effective_date AS "effectiveDate",operator_pct AS "operatorPct",venue_pct AS "venuePct",platform_pct AS "platformPct",reference
            FROM mrp_margin_terms WHERE location_id=? ORDER BY effective_date DESC
            """,location);
    }
}
