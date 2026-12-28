package com.broandbro.qrapp.mrp;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.opencsv.CSVReader;
import com.opencsv.CSVWriter;
import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MrpAccountingService {
    private final JdbcTemplate db;
    private final MrpPurchaseService purchases;
    private final MrpSaleLedger sales;
    private final ObjectMapper json;

    static final String[] HEADERS={"buyer_gstin","supplier_gstin","invoice_number","invoice_date","invoice_total","input_tax","availability"};
    static final String[] PURCHASE_COLUMNS={"receipt_id","invoice_date","supplier","supplier_gstin","buyer_gstin","invoice_number","invoice_total","product","batch_id","batch_code","hsn","expiry_date","quantity","remaining","written_off","gross_cost","input_tax","itc_status","itc_evidence","reviewed_by","reviewed_at","invoice_file","other_amount","other_tax"};
    static final String[] SALES_COLUMNS={"id","orderNumber","saleDate","name","quantity","sales","gst","taxable","grossCost","credit","margin","status","operatorShare","venueShare","platformShare"};
    static final String[] RECON_COLUMNS={"reconciliationId","buyerGstin","statementPeriod","sourceSha256","supplierGstin","invoiceNumber","invoiceDate","receiptId","bookTotal","bookTax","statementTotal","statementTax","availability","status"};
    record Invoice(String buyer,String supplier,String number,LocalDate date,BigDecimal total,BigDecimal tax,String availability) {
        String key(){return supplier+"|"+number.toUpperCase(Locale.ROOT)+"|"+date;}
    }
    record Snapshot(Long id,String buyerGstin,String period,String sourceSha256,List<Map<String,Object>> rows) {}

    static List<Invoice> parse(byte[] bytes,String buyer,YearMonth period) {
        if(bytes==null||bytes.length==0||bytes.length>4_000_000)throw MrpPurchaseService.bad("invalid_csv_size");
        List<Invoice> result=new ArrayList<>();
        Set<String> unique=new HashSet<>();
        try(var reader=new CSVReader(new InputStreamReader(new ByteArrayInputStream(bytes),StandardCharsets.UTF_8))){
            String[] header=reader.readNext();
            if(header!=null&&header.length>0)header[0]=header[0].replace("\uFEFF","");
            if(!Arrays.equals(header,HEADERS))throw MrpPurchaseService.bad("invalid_reconciliation_csv_header");
            String[] row;
            while((row=reader.readNext())!=null){
                if(row.length==1&&row[0].isBlank())continue;
                if(row.length!=7||result.size()>=5000)throw MrpPurchaseService.bad("invalid_reconciliation_csv_row");
                String rowBuyer=MrpPurchaseService.gstin(row[0]),supplier=MrpPurchaseService.gstin(row[1]);
                String number=MrpPurchaseService.required(row[2],80);
                LocalDate date=LocalDate.parse(row[3].trim());
                BigDecimal total=MrpPurchaseService.amount(new BigDecimal(row[4].trim()),true),tax=MrpPurchaseService.amount(new BigDecimal(row[5].trim()),false);
                String available=row[6].trim().toUpperCase(Locale.ROOT);
                if(!buyer.equals(rowBuyer)||supplier==null||date.isAfter(period.atEndOfMonth())||tax.compareTo(total)>=0||!Set.of("AVAILABLE","NOT_AVAILABLE","UNKNOWN").contains(available))
                    throw MrpPurchaseService.bad("invalid_reconciliation_invoice");
                var invoice=new Invoice(rowBuyer,supplier,number,date,total,tax,available);
                if(!unique.add(invoice.key()))throw MrpPurchaseService.bad("duplicate_reconciliation_invoice");
                result.add(invoice);
            }
        }catch(com.opencsv.exceptions.CsvValidationException|IOException|IllegalArgumentException|java.time.DateTimeException e){
            throw MrpPurchaseService.bad("invalid_reconciliation_csv");
        }
        return result;
    }
    static String validateBuyer(String buyer){String v=MrpPurchaseService.gstin(buyer);if(v==null)throw MrpPurchaseService.bad("buyer_gstin_required");return v;}
    static YearMonth period(String value){try{return YearMonth.parse(value);}catch(RuntimeException e){throw MrpPurchaseService.bad("invalid_statement_period");}}
    static String hash(byte[] bytes){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}}
    @Transactional
    public Snapshot reconcile(Authentication auth,Long location,String gstin,String month,byte[] file) throws IOException {
        var actor=purchases.actor(auth,location);
        String buyer=validateBuyer(gstin);YearMonth period=period(month);
        List<Invoice> invoices=parse(file,buyer,period);
        var books=db.queryForList("""
            SELECT r.id,r.supplier_gstin AS "supplierGstin",r.invoice_number AS "invoiceNumber",r.invoice_date AS "invoiceDate",
              r.invoice_total AS "bookTotal",sum(b.input_tax)+r.other_tax AS "bookTax",
              EXISTS(SELECT 1 FROM mrp_purchase_receipt x WHERE x.id<>r.id AND x.cancelled_at IS NULL AND x.buyer_gstin=r.buyer_gstin
                AND x.supplier_gstin=r.supplier_gstin AND lower(x.invoice_number)=lower(r.invoice_number) AND x.invoice_date=r.invoice_date) AS duplicate
            FROM mrp_purchase_receipt r JOIN mrp_purchase_batch b ON b.receipt_id=r.id
            WHERE r.location_id=? AND r.cancelled_at IS NULL AND r.buyer_gstin=? AND r.invoice_date<=?
            GROUP BY r.id ORDER BY r.id LIMIT 20001
            """,location,buyer,period.atEndOfMonth());
        if(books.size()>20000)throw MrpPurchaseService.bad("reconciliation_too_many_receipts");
        List<Map<String,Object>> rows=match(invoices,books,period);
        String sha=hash(file);
        Long id=db.queryForObject("""
            INSERT INTO mrp_gst_reconciliation(location_id,buyer_gstin,statement_period,source_sha256,result_json,created_by)
            VALUES(?,?,?,?,?,?) RETURNING id
            """,Long.class,location,buyer,period.atDay(1),sha,json.writeValueAsString(rows),actor.getId());
        return new Snapshot(id,buyer,period.toString(),sha,rows);
    }
    static List<Map<String,Object>> match(List<Invoice> invoices,List<Map<String,Object>> books,YearMonth period){
        Map<String,List<Map<String,Object>>> byKey=new LinkedHashMap<>();
        for(var b:books)byKey.computeIfAbsent(b.get("supplierGstin")+"|"+b.get("invoiceNumber").toString().toUpperCase(Locale.ROOT)+"|"+b.get("invoiceDate"),k->new ArrayList<>()).add(b);
        List<Map<String,Object>> rows=new ArrayList<>();Set<String> seen=new HashSet<>();
        for(var i:invoices){
            var found=byKey.getOrDefault(i.key(),List.of());seen.add(i.key());
            var r=new LinkedHashMap<String,Object>();
            r.put("supplierGstin",i.supplier());r.put("invoiceNumber",i.number());r.put("invoiceDate",i.date().toString());
            r.put("statementTotal",i.total());r.put("statementTax",i.tax());r.put("availability",i.availability());
            if(found.isEmpty())r.put("status","NO_LOCAL_RECEIPT");
            else if(found.size()!=1||Boolean.TRUE.equals(found.get(0).get("duplicate")))r.put("status","DUPLICATE_RECEIPT");
            else {
                var b=found.get(0);r.put("receiptId",b.get("id"));r.put("bookTotal",b.get("bookTotal"));r.put("bookTax",b.get("bookTax"));
                boolean equal=i.total().compareTo((BigDecimal)b.get("bookTotal"))==0&&i.tax().compareTo((BigDecimal)b.get("bookTax"))==0;
                r.put("status",!equal?"AMOUNT_MISMATCH":!i.availability().equals("AVAILABLE")?"AVAILABILITY_REVIEW":"MATCHED_REVIEW_REQUIRED");
            }
            rows.add(r);
        }
        for(var entry:byKey.entrySet())if(!seen.contains(entry.getKey()))for(var b:entry.getValue()){
            if(!YearMonth.from(LocalDate.parse(b.get("invoiceDate").toString())).equals(period))continue;
            var r=new LinkedHashMap<String,Object>(b);r.put("receiptId",r.remove("id"));r.put("invoiceDate",r.get("invoiceDate").toString());
            r.put("status","NOT_IN_UPLOAD");rows.add(r);
        }
        return rows;
    }
    @Transactional(readOnly=true)
    public Snapshot latest(Authentication auth,Long location,String gstin,String month) throws IOException {
        purchases.actor(auth,location);String buyer=validateBuyer(gstin);YearMonth period=period(month);
        var items=db.queryForList("SELECT id,source_sha256,result_json FROM mrp_gst_reconciliation WHERE location_id=? AND buyer_gstin=? AND statement_period=? ORDER BY id DESC LIMIT 1",location,buyer,period.atDay(1));
        if(items.isEmpty())return new Snapshot(null,buyer,month,null,List.of());
        var r=items.get(0);
        return new Snapshot(((Number)r.get("id")).longValue(),buyer,month,(String)r.get("source_sha256"),json.readValue((String)r.get("result_json"),new TypeReference<List<Map<String,Object>>>(){}));
    }
    static void range(LocalDate from,LocalDate to){
        if(from==null||to==null||to.isBefore(from)||ChronoUnit.DAYS.between(from,to)>92)throw MrpPurchaseService.bad("invalid_period");
    }
    @Transactional(readOnly=true)
    public byte[] export(Authentication auth,Long location,LocalDate from,LocalDate to,String kind){
        purchases.actor(auth,location);range(from,to);
        if("sales".equals(kind))return csv(SALES_COLUMNS,sales.report(auth,location,from,to));
        if(!"purchases".equals(kind))throw MrpPurchaseService.bad("invalid_export_kind");
        return csv(PURCHASE_COLUMNS,db.queryForList("""
            SELECT r.id receipt_id,r.invoice_date,r.supplier,r.supplier_gstin,r.buyer_gstin,r.invoice_number,r.invoice_total,
              p.name product,b.id batch_id,b.batch_code,b.hsn,b.expiry_date,b.quantity,b.remaining,b.written_off,b.gross_cost,b.input_tax,b.itc_status,
              b.itc_evidence,b.itc_reviewed_by reviewed_by,b.itc_reviewed_at reviewed_at,r.file_name invoice_file,r.other_amount,r.other_tax
            FROM mrp_purchase_receipt r JOIN mrp_purchase_batch b ON b.receipt_id=r.id
            JOIN location_product lp ON lp.id=b.location_product_id JOIN product_master p ON p.id=lp.product_id
            WHERE r.location_id=? AND r.cancelled_at IS NULL AND r.invoice_date BETWEEN ? AND ? ORDER BY r.invoice_date,r.id,b.id
            """,location,from,to));
    }
    static byte[] reconciliationCsv(Snapshot snapshot){
        return csv(RECON_COLUMNS,snapshot.rows().stream().map(r->{
            Map<String,Object> row=new LinkedHashMap<>(r);
            row.put("reconciliationId",snapshot.id());row.put("buyerGstin",snapshot.buyerGstin());
            row.put("statementPeriod",snapshot.period());row.put("sourceSha256",snapshot.sourceSha256());
            return row;
        }).toList());
    }
    static String safe(Object value){
        if(value==null)return "";
        String s=value.toString();
        if(value instanceof CharSequence&&!s.isEmpty()){
            String stripped=s.stripLeading();
            if((!stripped.isEmpty()&&"=+-@".indexOf(stripped.charAt(0))>=0)||s.startsWith("\t")||s.startsWith("\r")||s.startsWith("\n"))return "'"+s;
        }
        return s;
    }
    static byte[] csv(String[] columns,List<Map<String,Object>> rows){
        var out=new StringWriter();var writer=new CSVWriter(out);
        writer.writeNext(columns);
        for(var r:rows)writer.writeNext(Arrays.stream(columns).map(c->safe(r.get(c))).toArray(String[]::new));
        return ("\uFEFF"+out).getBytes(StandardCharsets.UTF_8);
    }
}
