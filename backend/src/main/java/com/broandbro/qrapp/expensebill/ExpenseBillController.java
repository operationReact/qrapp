package com.broandbro.qrapp.expensebill;

import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/** Supplier bills waiting to become operating expenses. Access to each location is checked by the service. */
@RestController
@RequestMapping("/api/admin/expense-bills")
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN','SUPERUSER')")
@RequiredArgsConstructor
public class ExpenseBillController {
    private final ExpenseBillService bills;

    @GetMapping
    public List<Map<String, Object>> open(Authentication auth, @RequestParam Long locationId) { return bills.open(auth, locationId); }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> upload(Authentication auth, @RequestParam Long locationId, @RequestParam MultipartFile file) throws IOException {
        return bills.upload(auth, locationId, file.getOriginalFilename(), file.getBytes());
    }

    /** The original file, or with ?page= one page of a PDF as a picture. */
    @GetMapping("/{id}/file")
    public ResponseEntity<byte[]> file(Authentication auth, @RequestParam Long locationId, @PathVariable Long id, @RequestParam(required = false) Integer page) {
        var f = bills.file(auth, locationId, id);
        boolean render = page != null && MediaType.APPLICATION_PDF_VALUE.equals(f.contentType());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(render ? MediaType.IMAGE_PNG_VALUE : f.contentType()))
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(f.name(), StandardCharsets.UTF_8).build().toString())
                .body(render ? BillFile.preview(f.bytes(), page) : f.bytes());
    }

    @PostMapping("/{id}/approve")
    public Map<String, Object> approve(Authentication auth, @RequestParam Long locationId, @PathVariable Long id, @RequestBody ExpenseBillService.Approval approval) {
        return bills.approve(auth, locationId, id, approval);
    }

    @PostMapping("/{id}/discard")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void discard(Authentication auth, @RequestParam Long locationId, @PathVariable Long id) { bills.discard(auth, locationId, id); }

    @PostMapping("/{id}/read-again")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void readAgain(Authentication auth, @RequestParam Long locationId, @PathVariable Long id) { bills.readAgain(auth, locationId, id); }
}
