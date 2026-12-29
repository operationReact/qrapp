package com.broandbro.qrapp.mrp;

import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.OrderItem;
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Allocation is atomic with checkout. Unreconciled opening/manual stock is never assumed to have a known cost. */
@Service
@RequiredArgsConstructor
public class MrpSaleLedger {
    private final JdbcTemplate db;
    private final EntityManager em;
    private final MrpPurchaseService purchases;
    private final MrpBatchBook book;
    private record Batch(long id,long remaining,LocalDate expiry) {}
    @Transactional
    public void capture(MenuItem menu,OrderItem item) {
        if(menu.getCatalogProduct()==null||menu.getLocation()==null)return;
        em.flush();
        var rows=db.queryForList("""
            SELECT lp.id,pi.available_quantity,p.tax_profile_id,p.hsn_sac
            FROM location_product lp JOIN product_inventory pi ON pi.location_product_id=lp.id
              JOIN product_master p ON p.id=lp.product_id
            WHERE lp.product_id=? AND lp.location_id=? FOR UPDATE OF pi
            """,menu.getCatalogProduct().getId(),menu.getLocation().getId());
        if(rows.isEmpty())return;
        var row=rows.get(0);long assignment=((Number)row.get("id")).longValue(),qty=item.getQuantity();
        long before=((Number)row.get("available_quantity")).longValue()+qty;
        // Stock that left the shelf without a record must not block the cost of every later sale.
        book.writeOffMissing(assignment,before);
        List<Batch> batches=db.query("""
            SELECT id,remaining,expiry_date FROM mrp_purchase_batch WHERE location_product_id=? AND remaining>0
              ORDER BY expiry_date NULLS LAST,id FOR UPDATE
            """,(rs,n)->new Batch(rs.getLong("id"),rs.getLong("remaining"),rs.getObject("expiry_date",LocalDate.class)),assignment);
        // Units sold are counted from stock without a bill first, then from the batch that expires first.
        long tracked=batches.stream().mapToLong(Batch::remaining).sum();
        LocalDate today=BusinessTime.today();
        batches=batches.stream().filter(b->b.expiry()==null||!b.expiry().isBefore(today)).toList();
        long sellable=batches.stream().mapToLong(Batch::remaining).sum();
        long allocatable=before<qty?0:Math.min(sellable,Math.max(0,qty-(before-tracked)));
        boolean known=allocatable==qty;
        boolean taxVerified=row.get("tax_profile_id")!=null&&Objects.equals(((Number)row.get("tax_profile_id")).longValue(),item.getTaxProfileId())
                &&row.get("hsn_sac")!=null&&Objects.equals(row.get("hsn_sac"),item.getHsnSac())&&item.getTaxableAmount()!=null&&item.getTotalTax()!=null;
        db.update("INSERT INTO mrp_sale_cost(order_item_id,location_product_id,quantity,status,tax_verified) VALUES(?,?,?,?,?)",
                item.getId(),assignment,qty,known?"ALLOCATED":"UNVERIFIED_STOCK",taxVerified);
        if(allocatable==0)return;
        long needed=allocatable;
        for(Batch b:batches) {
            if(needed==0)break;
            long take=Math.min(needed,b.remaining());
            db.update("UPDATE mrp_purchase_batch SET remaining=remaining-? WHERE id=?",take,b.id());
            db.update("INSERT INTO mrp_sale_batch(order_item_id,batch_id,quantity) VALUES(?,?,?)",item.getId(),b.id(),take);
            needed-=take;
        }
        if(needed!=0)throw new IllegalStateException("MRP allocation incomplete");
    }
    @Transactional
    public void reverse(Long orderItemId) {
        int changed=db.update("UPDATE mrp_sale_cost SET reversed=true WHERE order_item_id=? AND NOT reversed",orderItemId);
        if(changed==1)db.update("""
            UPDATE mrp_purchase_batch b SET remaining=b.remaining+a.quantity
            FROM mrp_sale_batch a WHERE a.batch_id=b.id AND a.order_item_id=?
            """,orderItemId);
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> report(Authentication auth,Long location,LocalDate from,LocalDate to) {
        purchases.actor(auth,location);
        if(from==null||to==null||to.isBefore(from)||ChronoUnit.DAYS.between(from,to)>92)throw MrpPurchaseService.bad("invalid_period");
        return db.queryForList("""
          WITH costs AS (
            SELECT a.order_item_id,round(sum(b.gross_cost*a.quantity/b.quantity),2) gross_cost,
             round(sum(CASE WHEN b.itc_status='ELIGIBLE' THEN b.input_tax*a.quantity/b.quantity ELSE 0 END),2) credit,
             bool_or(b.itc_status='PENDING') pending
            FROM mrp_sale_batch a JOIN mrp_purchase_batch b ON b.id=a.batch_id
            WHERE a.order_item_id IN (SELECT i.id FROM orders x JOIN order_item i ON i.order_id=x.id WHERE x.location_id=? AND x.created_at>=? AND x.created_at<?)
            GROUP BY a.order_item_id
          ), lines AS (
            SELECT oi.id, o.order_number, o.created_at::date AS sale_date, mi.name,oi.quantity,
              oi.total_customer_price AS sales,oi.total_tax AS gst,oi.taxable_amount AS taxable,
              CASE WHEN s.status='ALLOCATED' AND NOT s.reversed THEN c.gross_cost END gross_cost,
              CASE WHEN s.status='ALLOCATED' AND NOT s.reversed THEN c.credit END credit,
              CASE WHEN s.status='ALLOCATED' AND NOT s.reversed AND s.tax_verified AND NOT c.pending
                AND oi.taxable_amount IS NOT NULL AND oi.total_tax IS NOT NULL
                THEN oi.taxable_amount-c.gross_cost+c.credit END margin,
              CASE WHEN s.status IS NULL OR s.status<>'ALLOCATED' OR s.reversed THEN 'STOCK REVIEW'
                WHEN NOT s.tax_verified OR oi.taxable_amount IS NULL OR oi.total_tax IS NULL THEN 'TAX REVIEW'
                WHEN c.pending THEN 'ITC REVIEW' ELSE 'READY' END status,
              t.operator_pct,t.venue_pct,t.platform_pct,sc.unit_amount*oi.quantity AS decided
            FROM orders o JOIN order_item oi ON oi.order_id=o.id JOIN menu_item mi ON mi.id=oi.item_id
            LEFT JOIN mrp_sale_cost s ON s.order_item_id=oi.id LEFT JOIN costs c ON c.order_item_id=oi.id
            LEFT JOIN operator_product_credit sc ON sc.order_item_id=oi.id
            LEFT JOIN LATERAL (SELECT operator_pct,venue_pct,platform_pct FROM mrp_margin_terms t
              WHERE t.location_id=o.location_id AND t.effective_date<=o.created_at::date ORDER BY effective_date DESC LIMIT 1) t ON true
            WHERE o.location_id=? AND o.created_at>=? AND o.created_at<? AND mi.product_type='RETAIL_PRODUCT'
              AND o.status IN ('COMPLETED','DELIVERED') AND upper(o.payment_status)='PAID' AND NOT o.pre_order
              AND coalesce(o.refund_amount,0)=0 AND NOT EXISTS(SELECT 1 FROM order_refunds rf WHERE rf.order_id=o.id)
          ), shares AS (
            SELECT *,CASE WHEN margin IS NOT NULL THEN round(greatest(margin,0)*venue_pct/100,2) END venue_share,
              CASE WHEN margin IS NOT NULL AND platform_pct IS NOT NULL THEN least(round(greatest(margin,0)*platform_pct/100,2), greatest(margin,0)-round(greatest(margin,0)*venue_pct/100,2)) END platform_share FROM lines
          )
          SELECT id,order_number AS "orderNumber",sale_date AS "saleDate",name,quantity,sales,gst,taxable,gross_cost AS "grossCost",credit,
            margin,status,CASE WHEN decided IS NULL THEN venue_share END AS "venueShare",CASE WHEN decided IS NULL THEN platform_share ELSE margin-decided END AS "platformShare",
            CASE WHEN decided IS NOT NULL THEN decided WHEN margin IS NOT NULL AND operator_pct IS NOT NULL THEN margin-venue_share-platform_share END AS "operatorShare"
          FROM shares ORDER BY sale_date DESC,id DESC
          """,location,from.atStartOfDay(),to.plusDays(1).atStartOfDay(),location,from.atStartOfDay(),to.plusDays(1).atStartOfDay());
    }
}
