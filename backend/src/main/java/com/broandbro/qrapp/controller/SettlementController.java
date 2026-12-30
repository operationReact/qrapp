package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.RazorpaySettlementService;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** What Razorpay has paid into the company's bank account. Super admins only. */
@RestController
@RequestMapping("/api/admin/settlements")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class SettlementController {
    private final RazorpaySettlementService settlements;

    public SettlementController(RazorpaySettlementService settlements) { this.settlements = settlements; }

    @GetMapping
    public ResponseEntity<Map<String, Object>> overview(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        if (to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > 366) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid_period");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(settlements.overview(from, to));
    }

    @GetMapping("/{id}")
    public ResponseEntity<List<Map<String, Object>>> lines(@PathVariable String id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(settlements.lines(id));
    }

    /** Asks Razorpay now instead of at the next regular check. */
    @PostMapping("/check")
    public Map<String, Object> check() {
        boolean ran = settlements.check();
        return Map.of("ran", ran, "problem", settlements.lastCheckFailed());
    }
}
