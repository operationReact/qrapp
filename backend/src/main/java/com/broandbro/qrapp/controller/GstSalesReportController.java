package com.broandbro.qrapp.controller;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.apache.poi.ss.usermodel.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/gst-sales")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class GstSalesReportController {
    private final JdbcTemplate db;
    public GstSalesReportController(JdbcTemplate db){this.db=db;}

    @GetMapping("/export")
    @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public ResponseEntity<byte[]> export(@RequestParam LocalDate from,@RequestParam LocalDate to) throws IOException {
        if(to.isBefore(from)||ChronoUnit.DAYS.between(from,to)>92)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Choose a period of up to 93 days.");
        LocalDate end=to.plusDays(1);
        // Invoice dates define the invoice register; order dates are provided separately.
        var invoices=db.queryForList("""
            SELECT i.invoice_number,i.invoice_date,o.order_number,l.name AS location,i.supplier_gstin,
             i.supplier_state_code,i.place_of_supply,i.status AS invoice_status,o.status AS order_status,
             o.payment_status,i.payment_method,r.operating_model,r.operator_id,
             i.taxable_amount,i.discount_amount,i.cgst_amount,i.sgst_amount,i.igst_amount,i.total_tax,i.grand_total,
             CASE WHEN r.mrp_seller='OPERATOR' THEN op.legal_name END AS packed_seller,CASE WHEN r.mrp_seller='OPERATOR' THEN op.gstin END AS packed_seller_gstin,
             packed.taxable_amount AS packed_taxable,packed.cgst_amount AS packed_cgst,packed.sgst_amount AS packed_sgst,
             packed.igst_amount AS packed_igst,packed.total_tax AS packed_tax,packed.total AS packed_total,
             CASE WHEN o.id IS NULL THEN 'Missing order'
               WHEN r.operating_model='OPERATOR_MANAGED' THEN 'Review Section 9(5) versus other supplies'
               WHEN r.operating_model IS NULL THEN 'Historical operating model not recorded'
               ELSE 'Own sales - verify classification' END AS classification_review
            FROM invoice i LEFT JOIN orders o ON o.id=i.order_id
            LEFT JOIN locations l ON l.id=o.location_id
            LEFT JOIN operating_order_attribution a ON a.order_id=o.id
            LEFT JOIN location_operating_model_revision r ON r.id=a.revision_id
            LEFT JOIN food_court_operator op ON op.id=r.operator_id
            LEFT JOIN LATERAL (SELECT sum(oi.taxable_amount) AS taxable_amount,sum(oi.cgst_amount) AS cgst_amount,sum(oi.sgst_amount) AS sgst_amount,
               sum(oi.igst_amount) AS igst_amount,sum(oi.total_tax) AS total_tax,sum(oi.total_customer_price) AS total
              FROM order_item oi JOIN menu_item mi ON mi.id=oi.item_id AND mi.product_type='RETAIL_PRODUCT'
              WHERE oi.order_id=o.id AND r.mrp_seller='OPERATOR') packed ON true
            WHERE i.invoice_date>=? AND i.invoice_date<? ORDER BY i.invoice_date,i.invoice_number LIMIT 100001
            """,from,end);
        var lines=db.queryForList("""
            SELECT i.invoice_number,i.invoice_date,o.order_number,l.name AS location,i.supplier_gstin,
             r.operating_model,r.operator_id,oi.item_id,oi.hsn_sac,oi.quantity,oi.gst_rate,
             oi.gross_base_amount,oi.discount_amount,oi.taxable_amount,oi.cgst_amount,oi.sgst_amount,
             oi.igst_amount,oi.total_tax,oi.total_customer_price,
             CASE WHEN mi.product_type='RETAIL_PRODUCT' THEN 'Packed product' ELSE 'Food' END AS supply,
             CASE WHEN mi.product_type='RETAIL_PRODUCT' AND r.mrp_seller='OPERATOR' THEN op.legal_name ELSE 'Bro & Bro' END AS seller,
             CASE WHEN mi.product_type='RETAIL_PRODUCT' AND r.mrp_seller='OPERATOR' THEN op.gstin ELSE i.supplier_gstin END AS seller_gstin,
             CASE WHEN oi.gst_rate IS NULL OR oi.taxable_amount IS NULL OR oi.total_tax IS NULL
               OR oi.hsn_sac IS NULL OR oi.cgst_amount IS NULL OR oi.sgst_amount IS NULL OR oi.igst_amount IS NULL
               THEN 'Missing historical tax snapshot' ELSE 'Review supply classification' END AS review
            FROM invoice i JOIN orders o ON o.id=i.order_id JOIN order_item oi ON oi.order_id=o.id
            LEFT JOIN menu_item mi ON mi.id=oi.item_id
            LEFT JOIN locations l ON l.id=o.location_id
            LEFT JOIN operating_order_attribution a ON a.order_id=o.id
            LEFT JOIN location_operating_model_revision r ON r.id=a.revision_id
            LEFT JOIN food_court_operator op ON op.id=r.operator_id
            WHERE i.invoice_date>=? AND i.invoice_date<? ORDER BY i.invoice_date,i.id,oi.id LIMIT 100001
            """,from,end);
        var orders=db.queryForList("""
            SELECT o.order_number,o.created_at,o.completed_at,l.name AS location,o.status,o.payment_status,
             o.payment_method,o.pre_order,o.subtotal,o.coupon_discount,o.tax,o.grand_total,o.refund_status,o.refund_amount,
             i.invoice_number,i.invoice_date,CASE WHEN i.id IS NULL THEN 'No automatic invoice - review' ELSE 'Invoice exists' END AS review
            FROM orders o LEFT JOIN invoice i ON i.order_id=o.id LEFT JOIN locations l ON l.id=o.location_id
            WHERE o.created_at>=? AND o.created_at<? ORDER BY o.created_at,o.id LIMIT 100001
            """,from,end);
        var manual=db.queryForList("""
            SELECT m.invoice_number,m.invoice_date,m.status,m.source_type,m.link_type,o.order_number,m.linked_reference,
             i.invoice_number AS automatic_invoice_number,m.supplier_gstin,m.customer_gstin,m.place_of_supply_state_code,
             m.taxable_amount,m.discount_amount,m.cgst_amount,m.sgst_amount,m.igst_amount,m.total_tax,m.grand_total,
             m.cancelled_at,CASE WHEN i.id IS NOT NULL THEN 'Linked automatic invoice exists - avoid duplicate'
              WHEN m.link_type='LINKED' THEN 'Linked invoice - review original sale' ELSE 'Standalone - reconcile' END AS review
            FROM manual_invoice m LEFT JOIN orders o ON o.id=m.linked_order_id LEFT JOIN invoice i ON i.order_id=o.id
            WHERE m.invoice_date>=? AND m.invoice_date<? AND m.status IN ('FINALIZED','CANCELLED')
            ORDER BY m.invoice_date,m.id LIMIT 100001
            """,from,end);
        var manualLines=db.queryForList("""
            SELECT m.invoice_number,m.invoice_date,m.status,m.link_type,m.supplier_gstin,m.customer_gstin,mi.line_number,mi.hsn_sac,
             mi.quantity,mi.gst_rate,mi.taxable_amount,mi.cgst_amount,mi.sgst_amount,mi.igst_amount,mi.total_tax,mi.line_total
            FROM manual_invoice m JOIN manual_invoice_line_item mi ON mi.manual_invoice_id=m.id
            WHERE m.invoice_date>=? AND m.invoice_date<? AND m.status IN ('FINALIZED','CANCELLED')
            ORDER BY m.invoice_date,m.id,mi.line_number LIMIT 100001
            """,from,end);
        var refunds=db.queryForList("""
            SELECT rf.id AS refund_id,o.order_number,i.invoice_number,i.invoice_date,l.name AS location,
             rf.created_at,rf.completed_at,rf.status,rf.method,rf.amount,rf.provider_refund_id,
             adj.tax_reversal AS operator_settlement_tax_reversal,
             'Review GST credit note number, issue date and tax adjustment separately' AS review
            FROM order_refunds rf JOIN orders o ON o.id=rf.order_id
            LEFT JOIN invoice i ON i.order_id=o.id LEFT JOIN locations l ON l.id=o.location_id
            LEFT JOIN operator_refund_adjustment adj ON adj.refund_id=rf.id
            WHERE (rf.created_at>=? AND rf.created_at<?) OR (rf.completed_at>=? AND rf.completed_at<?)
            ORDER BY rf.id LIMIT 100001
            """,from,end,from,end);
        var cancellations=db.queryForList("""
            SELECT m.invoice_number,m.invoice_date,m.cancelled_at,m.customer_gstin,m.taxable_amount,m.total_tax,m.grand_total,
             'Review statutory credit note and previously filed period' AS review
            FROM manual_invoice m WHERE m.status='CANCELLED' AND m.cancelled_at>=? AND m.cancelled_at<?
            ORDER BY m.cancelled_at,m.id LIMIT 100001
            """,from.atStartOfDay(java.time.ZoneId.of("Asia/Kolkata")).toOffsetDateTime(),end.atStartOfDay(java.time.ZoneId.of("Asia/Kolkata")).toOffsetDateTime());
        var datasets=List.of(invoices,lines,orders,manual,manualLines,refunds,cancellations);
        if(datasets.stream().anyMatch(x->x.size()>100000))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Too many records. Export shorter periods to avoid truncation.");
        try(var wb=new SXSSFWorkbook(100);var output=new ByteArrayOutputStream()){
            try{
                var header=wb.createCellStyle();var font=wb.createFont();font.setBold(true);font.setColor(IndexedColors.WHITE.getIndex());
                header.setFont(font);header.setFillForegroundColor(IndexedColors.DARK_BLUE.getIndex());header.setFillPattern(FillPatternType.SOLID_FOREGROUND);
                var number=wb.createCellStyle();number.setDataFormat(wb.createDataFormat().getFormat("#,##0.00##"));
                var notes=wb.createSheet("Read me");String[][] information={
                    {"Bro & Bro - GST sales reconciliation","Accountant review workbook - not a portal upload or filed return"},
                    {"Period",from+" to "+to+" inclusive"},
                    {"Order register","By order creation date; includes all statuses; not a GST liability total"},
                    {"Invoice register","By recorded invoice date; gross issued values, before credit notes"},
                    {"Manual invoices","Separate register; linked invoices may duplicate automatic invoices"},
                    {"Refunds and cancellations","Review actual credit notes and their issue dates; payment refund is not automatically a GST credit note"},
                    {"Tax amounts","Historical snapshots only. Blank data is unknown, not zero. No forced 5% calculation."},
                    {"Classification","Own supplies and Section 9(5) must be classified independently, based on actual supply; operator attribution alone is not enough."},
                    {"GSTR-1","Review own B2B/B2C supplies, HSN/SAC, credit notes and Section 9(5) Table 15"},
                    {"GSTR-3B","Review own output liability and Section 9(5) Table 3.1.1(i) separately"},
                    {"Return preparation tabs","GSTIN-wise gross invoice totals and rate/HSN detail. Not a filed return or GSTN import template. Do not sum review categories without reconciliation."},
                    {"Official utility","https://www.gst.gov.in/download/returns"},
                    {"Restaurant rate","Qualifying restaurant service outside specified premises generally 5%; do not override actual recorded rates or classify other supplies as restaurant service."},
                    {"Scope","Sales and orders only. Other taxable receipts, expenses, ITC and tax obligations require separate accounting."},
                    {"Privacy","No customer phone numbers, payment credentials or bank details included."},
                    {"Timezone","Invoice dates as recorded. Order and refund timestamps as stored; manual cancellations use IST."}};
                for(int k=0;k<information.length;k++){var row=notes.createRow(k);for(int j=0;j<2;j++){var cell=row.createCell(j);cell.setCellValue(information[k][j]);if(k==0)cell.setCellStyle(header);}}
                notes.setColumnWidth(0,36*256);notes.setColumnWidth(1,110*256);notes.createFreezePane(0,1);
                var summary=wb.createSheet("Invoice totals");var sh=summary.createRow(0);String[] headings={"Source","Count","Taxable value","CGST","SGST","IGST","Recorded GST","Invoice value"};
                for(int i=0;i<headings.length;i++){var c=sh.createCell(i);c.setCellValue(headings[i]);c.setCellStyle(header);summary.setColumnWidth(i,23*256);}
                summaryRow(summary,1,"Automatic gross invoices",invoices,number);
                summaryRow(summary,2,"Manual finalized standalone",manual.stream().filter(r->"FINALIZED".equals(r.get("status"))&&"STANDALONE".equals(r.get("link_type"))).toList(),number);
                summary.createFreezePane(0,1);
                sheet(wb,"Invoice register",invoices,"invoice_number,invoice_date,order_number,location,supplier_gstin,supplier_state_code,place_of_supply,invoice_status,order_status,payment_status,payment_method,operating_model,operator_id,taxable_amount,discount_amount,cgst_amount,sgst_amount,igst_amount,total_tax,grand_total,classification_review",header,number);
                sheet(wb,"Item tax snapshots",lines,"invoice_number,invoice_date,order_number,location,supplier_gstin,operating_model,operator_id,item_id,supply,seller,seller_gstin,hsn_sac,quantity,gst_rate,gross_base_amount,discount_amount,taxable_amount,cgst_amount,sgst_amount,igst_amount,total_tax,total_customer_price,review",header,number);
                sheet(wb,"Orders",orders,"order_number,created_at,completed_at,location,status,payment_status,payment_method,pre_order,subtotal,coupon_discount,tax,grand_total,refund_status,refund_amount,invoice_number,invoice_date,review",header,number);
                sheet(wb,"Manual invoices",manual,"invoice_number,invoice_date,status,source_type,link_type,order_number,linked_reference,automatic_invoice_number,supplier_gstin,customer_gstin,place_of_supply_state_code,taxable_amount,discount_amount,cgst_amount,sgst_amount,igst_amount,total_tax,grand_total,cancelled_at,review",header,number);
                sheet(wb,"Manual item taxes",manualLines,"invoice_number,invoice_date,status,link_type,supplier_gstin,customer_gstin,line_number,hsn_sac,quantity,gst_rate,taxable_amount,cgst_amount,sgst_amount,igst_amount,total_tax,line_total",header,number);
                sheet(wb,"Refund review",refunds,"refund_id,order_number,invoice_number,invoice_date,location,created_at,completed_at,status,method,amount,provider_refund_id,operator_settlement_tax_reversal,review",header,number);
                sheet(wb,"Manual cancellation review",cancellations,"invoice_number,invoice_date,cancelled_at,customer_gstin,taxable_amount,total_tax,grand_total,review",header,number);
                var candidates=new java.util.ArrayList<Map<String,Object>>();
                for(var invoice:invoices){
                    var row=new java.util.LinkedHashMap<String,Object>(invoice);
                    String model=String.valueOf(invoice.get("operating_model"));
                    String category="SELF_OPERATED".equals(model)?"Own supplies - review 3.1(a)"
                        :"OPERATOR_MANAGED".equals(model)?"Operator supplies - review Table 15 / 3.1.1(i)"
                        :"Unclassified - resolve before filing";
                    if(!"ISSUED".equals(invoice.get("invoice_status")))category="Invoice status - review";
                    row.put("return_review",category);
                    BigDecimal packed=invoice.get("packed_seller")==null?null:(BigDecimal)invoice.get("packed_taxable");
                    if(packed!=null&&packed.signum()>0&&"ISSUED".equals(invoice.get("invoice_status"))){
                        // The operator's own packed products are the operator's supply: taken out of ours and listed under their GSTIN.
                        var theirs=new java.util.LinkedHashMap<String,Object>(row);
                        theirs.put("supplier_gstin",invoice.get("packed_seller_gstin"));
                        theirs.put("return_review","Operator's own packed products - operator files; TCS in GSTR-8");
                        String[][] parts={{"taxable_amount","packed_taxable"},{"cgst_amount","packed_cgst"},{"sgst_amount","packed_sgst"},
                            {"igst_amount","packed_igst"},{"total_tax","packed_tax"},{"grand_total","packed_total"}};
                        for(String[] part:parts){
                            theirs.put(part[0],invoice.get(part[1]));
                            if(row.get(part[0]) instanceof BigDecimal whole&&invoice.get(part[1]) instanceof BigDecimal share)row.put(part[0],whole.subtract(share));
                        }
                        candidates.add(theirs);
                    }
                    if(packed==null||!(row.get("grand_total") instanceof BigDecimal left)||left.signum()>0)candidates.add(row);
                }
                for(var invoice:manual){
                    var row=new java.util.LinkedHashMap<String,Object>(invoice);
                    row.put("return_review","FINALIZED".equals(invoice.get("status"))&&"STANDALONE".equals(invoice.get("link_type"))
                        ?"Manual standalone - classify and reconcile":"Manual linked/cancelled - review, avoid duplication");
                    candidates.add(row);
                }
                var grouped=groupTotals(candidates,List.of("supplier_gstin","return_review"),
                    List.of("taxable_amount","cgst_amount","sgst_amount","igst_amount","total_tax","grand_total"));
                sheet(wb,"GSTR3B preparation",grouped,"supplier_gstin,return_review,record_count,taxable_amount,cgst_amount,sgst_amount,igst_amount,total_tax,grand_total",header,number);
                var hsnRows=new java.util.ArrayList<Map<String,Object>>();
                for(var item:lines){
                    var row=new java.util.LinkedHashMap<String,Object>(item);
                    boolean own="Bro & Bro".equals(item.get("seller"));
                    row.put("supplier_gstin",item.get("seller_gstin"));
                    row.put("source",own?"Automatic - recipient status and classification review":"Operator's own packed products - not in your GSTR-1 sales");
                    hsnRows.add(row);
                }
                for(var item:manualLines){
                    var row=new java.util.LinkedHashMap<String,Object>(item);
                    row.put("source","Manual "+item.get("link_type")+" "+item.get("status")+" - reconcile");
                    hsnRows.add(row);
                }
                var hsn=groupTotals(hsnRows,List.of("supplier_gstin","source","hsn_sac","gst_rate"),
                    List.of("taxable_amount","cgst_amount","sgst_amount","igst_amount","total_tax"));
                sheet(wb,"GSTR1 HSN preparation",hsn,"supplier_gstin,source,hsn_sac,gst_rate,record_count,taxable_amount,cgst_amount,sgst_amount,igst_amount,total_tax",header,number);
                BigDecimal tcsRate=MrpGstController.tcsPercent(db);
                var tcs=groupTotals(invoices.stream().filter(i->i.get("packed_seller")!=null&&i.get("packed_taxable")!=null&&"ISSUED".equals(i.get("invoice_status")))
                    .map(i->{Map<String,Object> row=new java.util.LinkedHashMap<>();row.put("operator",i.get("packed_seller"));row.put("operator_gstin",i.get("packed_seller_gstin"));
                        row.put("net_taxable_value",i.get("packed_taxable"));row.put("gst_passed_to_operator",i.get("packed_tax"));return row;}).toList(),
                    List.of("operator","operator_gstin"),List.of("net_taxable_value","gst_passed_to_operator"));
                for(var row:tcs){row.put("tcs_rate_percent",tcsRate);
                    if(row.get("net_taxable_value") instanceof BigDecimal value)row.put("tcs",OperatingModelController.percent(value,tcsRate));
                    row.put("review","Before returned goods. Match with settlements, then file GSTR-8");}
                sheet(wb,"GSTR8 TCS preparation",tcs,"operator,operator_gstin,record_count,net_taxable_value,gst_passed_to_operator,tcs_rate_percent,tcs,review",header,number);
                wb.write(output);
                return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=BroBro-GST-"+from+"-"+to+".xlsx")
                    .cacheControl(CacheControl.noStore()).body(output.toByteArray());
            }finally{wb.dispose();}
        }
    }
    static List<Map<String,Object>> groupTotals(List<Map<String,Object>> records,List<String> dimensions,List<String> measures){
        var groups=new java.util.LinkedHashMap<List<String>,List<Map<String,Object>>>();
        for(var row:records){
            var key=dimensions.stream().map(k->row.get(k)==null?"MISSING - review":row.get(k).toString()).toList();
            groups.computeIfAbsent(key,k->new java.util.ArrayList<>()).add(row);
        }
        var result=new java.util.ArrayList<Map<String,Object>>();
        for(var entry:groups.entrySet()){
            var out=new java.util.LinkedHashMap<String,Object>();
            for(int i=0;i<dimensions.size();i++)out.put(dimensions.get(i),entry.getKey().get(i));
            out.put("record_count",entry.getValue().size());
            for(String measure:measures){
                if(entry.getValue().stream().anyMatch(r->r.get(measure)==null))out.put(measure,"Incomplete - review");
                else out.put(measure,entry.getValue().stream().map(r->new BigDecimal(r.get(measure).toString())).reduce(BigDecimal.ZERO,BigDecimal::add));
            }
            result.add(out);
        }
        return result;
    }
    private static void summaryRow(Sheet s,int index,String label,List<Map<String,Object>> data,CellStyle style){
        var row=s.createRow(index);row.createCell(0).setCellValue(label);row.createCell(1).setCellValue(data.size());
        String[] fields={"taxable_amount","cgst_amount","sgst_amount","igst_amount","total_tax","grand_total"};
        for(int i=0;i<fields.length;i++){
            final String field=fields[i];
            var cell=row.createCell(i+2);
            if(data.stream().anyMatch(r->r.get(field)==null)){cell.setCellValue("Incomplete");continue;}
            BigDecimal amount=data.stream().map(r->new BigDecimal(r.get(field).toString())).reduce(BigDecimal.ZERO,BigDecimal::add);
            cell.setCellValue(amount.doubleValue());cell.setCellStyle(style);
        }
    }
    private static void sheet(SXSSFWorkbook wb,String name,List<Map<String,Object>> data,String columns,CellStyle header,CellStyle number){
        var s=wb.createSheet(name);String[] fields=columns.split(",");
        var first=s.createRow(0);
        for(int i=0;i<fields.length;i++){var cell=first.createCell(i);cell.setCellValue(fields[i]);cell.setCellStyle(header);s.setColumnWidth(i,(fields[i].contains("review")?56:23)*256);}
        int index=1;
        for(var values:data){var row=s.createRow(index++);for(int i=0;i<fields.length;i++){
            Object v=values.get(fields[i]);if(v==null)continue;
            var cell=row.createCell(i);
            if(v instanceof BigDecimal d){cell.setCellValue(d.doubleValue());cell.setCellStyle(number);}
            else if(v instanceof Boolean b)cell.setCellValue(b);
            else cell.setCellValue(v.toString()); // Preserve identifiers as text; never interpret user data as formulas.
        }}
        s.createFreezePane(0,1);
        s.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0,Math.max(0,index-1),0,fields.length-1));
    }
}
