package com.broandbro.qrapp.mrp;

import com.broandbro.qrapp.expensebill.BillFile;
import com.broandbro.qrapp.expensebill.BillReader;
import java.io.IOException;
import java.time.LocalDate;
import java.util.Map;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/mrp-product/engine")
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN','SUPERUSER','MANAGER')")
@RequiredArgsConstructor
public class MrpEngineController {
    private final MrpPurchaseService purchases;
    private final MrpSaleLedger sales;
    private final BillReader reader;
    private final MrpAccountingService accounting;

    @PostMapping(value="/read",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public BillReader.Draft read(Authentication auth,@RequestParam Long locationId,@RequestParam MultipartFile file) throws IOException {
        purchases.actor(auth,locationId);
        BillFile bill=BillFile.of(file.getOriginalFilename(),file.getBytes());
        try { return reader.read(bill.bytes(),bill.contentType()); }
        catch(BillReader.ReadFailure e){throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,e.code);}
    }
    @PostMapping(value="/purchases",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,Object> receive(Authentication auth,@RequestParam Long locationId,@RequestPart("receipt") MrpPurchaseService.Receipt receipt,
                                      @RequestPart(value="file",required=false) MultipartFile file) throws IOException {
        return purchases.receive(auth,locationId,receipt,file==null?null:BillFile.of(file.getOriginalFilename(),file.getBytes()));
    }
    @GetMapping("/purchases")
    public List<Map<String,Object>> purchases(Authentication auth,@RequestParam Long locationId){return purchases.purchases(auth,locationId);}
    @GetMapping("/setup")
    public Map<String,Object> setup(Authentication auth,@RequestParam Long locationId){return purchases.setup(auth,locationId);}
    @PutMapping("/product-gst")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN','SUPERUSER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void productGst(Authentication auth,@RequestParam Long locationId,@RequestBody MrpPurchaseService.ProductGst request){purchases.saveProductGst(auth,locationId,request);}
    @PostMapping("/purchases/{id}/cancel")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN','SUPERUSER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(Authentication auth,@RequestParam Long locationId,@PathVariable Long id){purchases.cancel(auth,locationId,id);}
    @GetMapping("/purchases/{id}/file")
    public ResponseEntity<byte[]> file(Authentication auth,@RequestParam Long locationId,@PathVariable Long id){
        var file=purchases.file(auth,locationId,id);
        return ResponseEntity.ok().header("X-Content-Type-Options","nosniff").header(HttpHeaders.CACHE_CONTROL,"private, no-store")
            .contentType(MediaType.parseMediaType(file.type())).body(file.bytes());
    }
    @GetMapping("/batches")
    public List<Map<String,Object>> batches(Authentication auth,@RequestParam Long locationId){return purchases.batches(auth,locationId);}
    @PutMapping("/batches/{id}/itc")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN','SUPERUSER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void review(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestBody MrpPurchaseService.Review review){purchases.review(auth,locationId,id,review);}
    @GetMapping("/terms")
    public List<Map<String,Object>> terms(Authentication auth,@RequestParam Long locationId){return purchases.terms(auth,locationId);}
    @PostMapping("/terms")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN','SUPERUSER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveTerms(Authentication auth,@RequestParam Long locationId,@RequestBody MrpPurchaseService.Terms terms){purchases.saveTerms(auth,locationId,terms);}
    @GetMapping("/margins")
    public List<Map<String,Object>> margins(Authentication auth,@RequestParam Long locationId,@RequestParam LocalDate from,@RequestParam LocalDate to){return sales.report(auth,locationId,from,to);}
    @GetMapping("/exports/{kind}")
    public ResponseEntity<byte[]> export(Authentication auth,@RequestParam Long locationId,@PathVariable String kind,
                                         @RequestParam LocalDate from,@RequestParam LocalDate to) {
        byte[] bytes=accounting.export(auth,locationId,from,to,kind);
        return download(bytes,"mrp-"+kind+"-"+from+"-"+to+".csv");
    }
    @GetMapping("/reconciliation")
    public MrpAccountingService.Snapshot reconciliation(Authentication auth,@RequestParam Long locationId,
                        @RequestParam String buyerGstin,@RequestParam String period) throws IOException {
        return accounting.latest(auth,locationId,buyerGstin,period);
    }
    @PostMapping(value="/reconciliation",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public MrpAccountingService.Snapshot reconcile(Authentication auth,@RequestParam Long locationId,
                        @RequestParam String buyerGstin,@RequestParam String period,@RequestParam("file") MultipartFile file) throws IOException {
        if(file.isEmpty()||file.getSize()>4_000_000)throw MrpPurchaseService.bad("invalid_csv_size");
        return accounting.reconcile(auth,locationId,buyerGstin,period,file.getBytes());
    }
    @GetMapping("/reconciliation/export")
    public ResponseEntity<byte[]> reconciliationExport(Authentication auth,@RequestParam Long locationId,
                        @RequestParam String buyerGstin,@RequestParam String period) throws IOException {
        var result=accounting.latest(auth,locationId,buyerGstin,period);
        return download(MrpAccountingService.reconciliationCsv(result),"mrp-reconciliation-"+result.period()+".csv");
    }
    private ResponseEntity<byte[]> download(byte[] bytes,String filename) {
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\""+filename+"\"")
            .header(HttpHeaders.CACHE_CONTROL,"no-store").contentType(MediaType.parseMediaType("text/csv; charset=UTF-8")).body(bytes);
    }
}
