package com.broandbro.qrapp.exclusive;

import com.broandbro.qrapp.expensebill.BillFile;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/admin/exclusive-menu")
@PreAuthorize("hasAnyRole('SUPER_ADMIN', 'SUPERUSER')")
public class ExclusiveMenuController {
    private final ExclusiveMenuService menu;
    public ExclusiveMenuController(ExclusiveMenuService menu) { this.menu = menu; }
    public record Shown(Boolean visible, Boolean removed) {}

    @GetMapping
    public Map<String, Object> read(Authentication auth, @RequestParam Long locationId) { return menu.read(auth, locationId); }
    @PostMapping("/items")
    public Map<String, Object> save(Authentication auth, @RequestParam Long locationId, @RequestBody ExclusiveMenuService.Item item) { return menu.save(auth, locationId, item); }
    @PatchMapping("/items/{productId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void show(Authentication auth, @RequestParam Long locationId, @PathVariable Long productId, @RequestBody Shown shown) { menu.show(auth, locationId, productId, shown.visible(), shown.removed()); }
    @PostMapping("/copy")
    public Map<String, Object> copy(Authentication auth, @RequestParam Long locationId, @RequestParam Long from) { return menu.copy(auth, locationId, from); }

    @GetMapping("/sheet")
    public ResponseEntity<byte[]> sheet(Authentication auth, @RequestParam Long locationId) {
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"exclusive-menu.xlsx\"").header(HttpHeaders.CACHE_CONTROL, "no-store")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).body(menu.template(auth, locationId));
    }
    @PostMapping(value = "/sheet/check", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public List<ExclusiveMenuService.CheckedRow> check(Authentication auth, @RequestParam Long locationId, @RequestParam MultipartFile file) throws IOException { return menu.check(auth, locationId, file.getBytes()); }
    @PostMapping("/sheet/save")
    public Map<String, Object> saveRows(Authentication auth, @RequestParam Long locationId, @RequestBody List<ExclusiveMenuService.SheetRow> rows) { return menu.saveRows(auth, locationId, rows); }

    @PostMapping("/suppliers")
    public Map<String, Object> supplier(Authentication auth, @RequestParam Long locationId, @RequestBody ExclusiveMenuService.Supplier supplier) { return menu.saveSupplier(auth, locationId, supplier); }
    @PostMapping(value = "/bills", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> receive(Authentication auth, @RequestParam Long locationId, @RequestPart("bill") ExclusiveMenuService.Bill bill, @RequestPart(value = "file", required = false) MultipartFile file) throws IOException {
        return menu.receive(auth, locationId, bill, file == null || file.isEmpty() ? null : BillFile.of(file.getOriginalFilename(), file.getBytes()));
    }
    @PostMapping("/bills/{id}/undo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void undoBill(Authentication auth, @RequestParam Long locationId, @PathVariable Long id) { menu.undoBill(auth, locationId, id); }
    @PostMapping("/payments")
    public Map<String, Object> pay(Authentication auth, @RequestParam Long locationId, @RequestBody ExclusiveMenuService.Payment payment) { return menu.pay(auth, locationId, payment); }
    @PostMapping("/payments/{id}/undo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void undoPayment(Authentication auth, @RequestParam Long locationId, @PathVariable Long id) { menu.undoPayment(auth, locationId, id); }
}
