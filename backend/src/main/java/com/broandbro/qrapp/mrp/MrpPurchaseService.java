package com.broandbro.qrapp.mrp;

import com.broandbro.qrapp.dto.ProductInventoryMovementRequest;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.expensebill.BillFile;
import com.broandbro.qrapp.service.ProductCatalogService;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.time.BusinessTime;
import java.math.BigDecimal;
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
                       BigDecimal grossCost, BigDecimal inputTax, String hsn) {}
    public record Receipt(String supplier, String supplierGstin, String buyerGstin, String invoiceNumber,
                          LocalDate invoiceDate, BigDecimal invoiceTotal, List<Line> lines) {}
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
            required(l.batchCode(),80);
            if(!required(l.hsn(),20).matches("[0-9]{4,8}"))throw bad("invalid_hsn");
            BigDecimal gross=amount(l.grossCost(),true), tax=amount(l.inputTax(),false);
            if(tax.compareTo(gross)>=0)throw bad("tax_exceeds_cost");
            total=total.add(gross);
        }
        if(total.compareTo(amount(r.invoiceTotal(),true))!=0)throw bad("invoice_total_mismatch");
    }
    @Transactional
    @CacheEvict(cacheNames={"menu","menuRecommended"},allEntries=true)
    public Map<String,Object> receive(Authentication auth,Long location,Receipt r,BillFile file) {
        User user=actor(auth,location);validate(r);
        Long id;
        try {
            id=db.queryForObject("""
                INSERT INTO mrp_purchase_receipt(location_id,supplier,supplier_gstin,buyer_gstin,invoice_number,invoice_date,invoice_total,file_name,file_type,file_bytes,file_hash,created_by)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id
                """,Long.class,location,required(r.supplier(),120),gstin(r.supplierGstin()),gstin(r.buyerGstin()),required(r.invoiceNumber(),80),r.invoiceDate(),r.invoiceTotal(),
                file==null?null:file.name(),file==null?null:file.contentType(),file==null?null:file.bytes(),file==null?null:file.hash(),user.getId());
        } catch(DuplicateKeyException ex) {throw new ResponseStatusException(HttpStatus.CONFLICT,"purchase_already_recorded");}
        // Deterministic lock order across multi-product receipts.
        for(Line l:r.lines().stream().sorted(Comparator.comparing(Line::productId)).toList()) {
            var assignment=db.queryForList("SELECT id FROM location_product WHERE location_id=? AND product_id=?",Long.class,location,l.productId());
            if(assignment.size()!=1)throw bad("product_not_assigned_to_location");
            var m=new ProductInventoryMovementRequest();m.setLocationId(location);m.setMovementType("ADD_STOCK");
            m.setQuantity(l.quantity());m.setReason("Purchase invoice "+r.invoiceNumber());m.setReferenceId("MRP-PURCHASE-"+id);
            catalog.recordMovement(l.productId(),m,auth);
            db.update("""
                INSERT INTO mrp_purchase_batch(receipt_id,location_product_id,batch_code,expiry_date,quantity,remaining,gross_cost,input_tax,hsn,itc_status)
                VALUES(?,?,?,?,?,?,?,?,?,?)
                """,id,assignment.get(0),l.batchCode(),l.expiryDate(),l.quantity(),l.quantity(),l.grossCost(),l.inputTax(),l.hsn(),
                l.inputTax().signum()==0?"INELIGIBLE":"PENDING");
        }
        return Map.of("id",id);
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> purchases(Authentication auth, Long location) {
        actor(auth,location);
        return db.queryForList("""
            SELECT r.id,r.supplier,r.invoice_number AS "invoiceNumber",r.invoice_date AS "invoiceDate",r.invoice_total AS "invoiceTotal",r.file_name AS "fileName",
              coalesce(sum(b.input_tax),0) AS "inputTax",coalesce(sum(b.quantity),0) AS quantity
            FROM mrp_purchase_receipt r JOIN mrp_purchase_batch b ON b.receipt_id=r.id
            WHERE r.location_id=? GROUP BY r.id ORDER BY r.id DESC LIMIT 100
            """,location);
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> batches(Authentication auth, Long location) {
        actor(auth,location);
        return db.queryForList("""
            SELECT b.id,p.name,r.invoice_number AS "invoiceNumber",b.batch_code AS "batchCode",b.expiry_date AS "expiryDate",
              b.quantity,b.remaining,b.gross_cost AS "grossCost",b.input_tax AS "inputTax",b.itc_status AS "itcStatus",b.hsn,
              r.buyer_gstin AS "buyerGstin",r.supplier_gstin AS "supplierGstin"
            FROM mrp_purchase_batch b JOIN mrp_purchase_receipt r ON r.id=b.receipt_id
            JOIN location_product lp ON lp.id=b.location_product_id JOIN product_master p ON p.id=lp.product_id
            WHERE r.location_id=? ORDER BY b.id DESC LIMIT 500
            """,location);
    }
    @Transactional
    public void review(Authentication auth,Long location,Long id,Review review) {
        User user=actor(auth,location);access.requireSuperAdmin(user);
        if(review==null||review.status()==null||!Set.of("ELIGIBLE","INELIGIBLE").contains(review.status()))throw bad("invalid_itc_status");
        String evidence=required(review.evidence(),200);
        int changed=db.update("""
            UPDATE mrp_purchase_batch b SET itc_status=?,itc_evidence=?,itc_reviewed_by=?,itc_reviewed_at=now()
            FROM mrp_purchase_receipt r WHERE r.id=b.receipt_id AND r.location_id=? AND b.id=? AND b.itc_status='PENDING'
              AND (?='INELIGIBLE' OR (r.supplier_gstin IS NOT NULL AND r.buyer_gstin IS NOT NULL AND b.input_tax>0))
            """,review.status(),evidence,user.getId(),location,id,review.status());
        if(changed!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"itc_review_not_available");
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
