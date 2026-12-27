package com.broandbro.qrapp.mrp;

import com.broandbro.qrapp.expensebill.BillFile;
import com.broandbro.qrapp.expensebill.BillReader;
import java.io.IOException;
import java.time.LocalDate;
import java.util.Map;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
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
}
