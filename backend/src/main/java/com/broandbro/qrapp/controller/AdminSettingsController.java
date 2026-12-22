package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.AppSettingService;
import com.broandbro.qrapp.service.PaymentService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * Payment methods per location.
 *
 * GET   /admin/settings            — read a location's payment methods
 * PATCH /admin/settings/{method}   — switch one on or off for a location (super admin only)
 */
@RestController
@RequestMapping("/admin/settings")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPERUSER')")
public class AdminSettingsController {

    private final AppSettingService appSettingService;
    private final PaymentService paymentService;

    @GetMapping
    public ResponseEntity<Map<String, Object>> getSettings(
            @RequestParam(required = false) Long locationId) {
        return ResponseEntity.ok(Map.of(
                "payAtStallEnabled", appSettingService.isPayAtStallEnabled(locationId),
                "razorpayEnabled", appSettingService.isRazorpayEnabled(locationId, paymentService.isRazorpayEnabled()),
                "phonepeEnabled", paymentService.isPhonePeEnabled(locationId),
                "phonepeConfigured", paymentService.isPhonePeConfigured(),
                "walletEnabled", appSettingService.isWalletEnabled(locationId)
        ));
    }

    @PatchMapping("/{method}")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'SUPERUSER')")
    public ResponseEntity<Map<String, Object>> togglePayment(
            @PathVariable String method, @RequestParam(required = false) Long locationId,
            @RequestBody Map<String, Boolean> body) {
        boolean enabled = Boolean.TRUE.equals(body.get("enabled"));
        if (locationId == null) {
            // A change without a location used to edit a hidden default that location settings override.
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.BAD_REQUEST, "locationId_required");
        }
        switch (method) {
            case "wallet" -> appSettingService.setWalletEnabled(locationId, enabled);
            case "razorpay" -> appSettingService.setRazorpayEnabled(locationId, enabled);
            case "phonepe" -> {
                if (enabled && !paymentService.isPhonePeConfigured()) {
                    throw new org.springframework.web.server.ResponseStatusException(
                            org.springframework.http.HttpStatus.CONFLICT, "phonepe_not_configured");
                }
                appSettingService.setPhonePeEnabled(locationId, enabled);
            }
            case "pay-at-stall" -> appSettingService.setPayAtStallEnabled(locationId, enabled);
            default -> throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "payment_method_not_found");
        }
        return ResponseEntity.ok(Map.of("enabled", enabled, "method", method));
    }
}
