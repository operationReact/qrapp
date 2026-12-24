package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.dto.*;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.AppSettingService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.service.WalletService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import jakarta.validation.Valid;

@Slf4j
@RestController
@RequestMapping("/api/wallet")
@RequiredArgsConstructor
@Validated
public class WalletController {
    private final WalletService walletService;
    private final UserService userService;
    private final AppSettingService appSettingService;
    private final com.broandbro.qrapp.service.PaymentService paymentService;
    private final com.broandbro.qrapp.service.PhonePePaymentService phonePePaymentService;
    private final com.broandbro.qrapp.service.RazorpayReconciliationService razorpayReconciliation;

    @GetMapping("/balance")
    public ResponseEntity<WalletBalanceResponse> balance(Authentication authentication) {
        User u = resolveCurrentUser(authentication);
        if (u == null) {
            log.warn("Wallet balance request without valid authentication");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        WalletBalanceResponse res = walletService.getBalance(u);
        return ResponseEntity.ok(res);
    }

    @GetMapping("/top-up-config")
    public ResponseEntity<java.util.Map<String, Object>> topUpConfig() {
        return ResponseEntity.ok(java.util.Map.of("minAmount", appSettingService.getWalletMinTopUp()));
    }

    @GetMapping("/overview")
    public ResponseEntity<WalletOverviewResponse> overview(Authentication authentication) {
        User u = resolveCurrentUser(authentication);
        if (u == null) {
            log.warn("Wallet overview request without valid authentication");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(walletService.getOverview(u));
    }

    @GetMapping("/transactions")
    public ResponseEntity<Page<WalletTransactionSummaryDto>> transactions(
            @RequestParam(value = "page", defaultValue = "0") Integer page,
            @RequestParam(value = "size", defaultValue = "20") Integer size,
            @RequestParam(value = "kind", defaultValue = "ALL") String kind,
            Authentication authentication
    ) {
        User u = resolveCurrentUser(authentication);
        if (u == null) {
            log.warn("Wallet transactions request without valid authentication");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        int safePage = page == null ? 0 : Math.max(0, page);
        int safeSize = size == null ? 20 : Math.max(1, Math.min(size, 50));
        return ResponseEntity.ok(walletService.getTransactions(u, kind, PageRequest.of(safePage, safeSize)));
    }

    @PostMapping("/create-order")
    public ResponseEntity<?> createOrder(@Valid @RequestBody CreateRazorpayOrderRequest req,
                                                                   Authentication authentication) {
        User u = resolveCurrentUser(authentication);
        if (u == null) {
            log.warn("Wallet create-order request without valid authentication");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        if (!appSettingService.isWalletEnabled(req.getLocationId())) return walletOff();
        if (req.getLocationId() != null && !paymentService.isRazorpayEnabled(req.getLocationId())) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(java.util.Map.of("message", "Razorpay is not available at this location."));
        }
        return ResponseEntity.ok(walletService.createRazorpayOrder(u, req));
    }

    @PostMapping("/phonepe/create-order")
    public ResponseEntity<?> createPhonePeOrder(
            @Valid @RequestBody com.broandbro.qrapp.dto.PhonePeTopUpRequest req,
            @org.springframework.web.bind.annotation.RequestHeader(value = "Origin", required = false) String origin,
            Authentication authentication) {
        User u = resolveCurrentUser(authentication);
        if (u == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        if (!appSettingService.isWalletEnabled(req.getLocationId())) return walletOff();
        if (!paymentService.isPhonePeEnabled(req.getLocationId())) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(java.util.Map.of("message", "PhonePe is not available at this location."));
        }
        return ResponseEntity.ok(phonePePaymentService.startWalletTopUp(u, req.getAmount(), origin));
    }

    @PostMapping("/verify-payment")
    public ResponseEntity<?> verifyPayment(@Valid @RequestBody VerifyPaymentRequest req,
                                           Authentication authentication) {
        User u = resolveCurrentUser(authentication);
        if (u == null) {
            log.warn("Wallet verify-payment request without valid authentication");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(java.util.Map.of("status", razorpayReconciliation.confirmTopUp(u, req)));
    }

    /** Where a top-up stands, for the app to show while Razorpay finishes. */
    @GetMapping("/top-ups/{providerOrderId}")
    public ResponseEntity<?> topUp(@PathVariable String providerOrderId, Authentication authentication) {
        User u = resolveCurrentUser(authentication);
        if (u == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(java.util.Map.of("status", razorpayReconciliation.refreshTopUp(u, providerOrderId)));
    }

    private static ResponseEntity<?> walletOff() {
        return ResponseEntity.badRequest().body(java.util.Map.of("message", "The wallet isn't in use at this food court."));
    }

    private User resolveCurrentUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            log.debug("Authentication is null or not authenticated");
            return null;
        }

        String phone = authentication.getName();
        log.debug("Resolving user with phone: {}", phone);

        if (phone == null || phone.isBlank()) {
            log.warn("Authentication principal (phone) is null or blank");
            return null;
        }

        var userOpt = userService.findByPhone(phone);
        if (userOpt.isEmpty()) {
            log.warn("User not found with phone: {}", phone);
        }

        return userOpt.orElse(null);
    }
}
