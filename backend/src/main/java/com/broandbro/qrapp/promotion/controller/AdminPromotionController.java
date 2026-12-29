package com.broandbro.qrapp.promotion.controller;

import com.broandbro.qrapp.promotion.dto.CreatePromotionRequest;
import com.broandbro.qrapp.promotion.dto.PromotionResponse;
import com.broandbro.qrapp.promotion.dto.PromotionResults;
import com.broandbro.qrapp.promotion.service.AdminPromotionService;
import com.broandbro.qrapp.promotion.service.PromotionResultsService;
import com.broandbro.qrapp.service.OperatorAccess;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Admin Promotion API — requires ROLE_ADMIN.
 *
 * GET    /api/admin/promotions          — list all
 * GET    /api/admin/promotions/results  — what customers' orders did with them
 * GET    /api/admin/promotions/{id}     — get single
 * POST   /api/admin/promotions          — create
 * PATCH  /api/admin/promotions/{id}/toggle — toggle active/inactive
 * DELETE /api/admin/promotions/{id}     — delete
 */
@Slf4j
@RestController
@RequestMapping("/api/admin/promotions")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminPromotionController {

    private final AdminPromotionService adminService;
    private final LocationAccessService locationAccessService;
    private final UserService userService;
    private final PromotionResultsService resultsService;
    private final OperatorAccess operatorAccess;

    @GetMapping
    public ResponseEntity<List<PromotionResponse>> getAllPromotions(
            @RequestParam(required = false) Long locationId,
            Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user);
        Optional<List<Long>> scope = locationAccessService.resolveDashboardLocationScope(user, locationId);
        return ResponseEntity.ok(adminService.getAllPromotions(scope));
    }

    /** What the orders say: who is ordering, which offers they used and which rewards they earned. */
    @GetMapping("/results")
    public ResponseEntity<PromotionResults> getResults(
            @RequestParam(required = false) Long locationId,
            Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user);
        Optional<List<Long>> scope = locationAccessService.resolveDashboardLocationScope(user, locationId);
        if (locationId != null ? operatorAccess.limited(user, locationId) : operatorAccess.limitedAnywhere(user)) {
            throw new AccessDeniedException("operator_access");
        }
        return ResponseEntity.ok(resultsService.results(scope));
    }

    @GetMapping("/{id}")
    public ResponseEntity<PromotionResponse> getPromotion(@PathVariable Long id) {
        try {
            return ResponseEntity.ok(adminService.getPromotion(id));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping
    public ResponseEntity<?> createPromotion(
            @RequestBody CreatePromotionRequest request,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "system";
        try {
            PromotionResponse response = adminService.createPromotion(request, actor);
            return ResponseEntity.status(HttpStatus.CREATED).body(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updatePromotion(
            @PathVariable Long id,
            @RequestBody CreatePromotionRequest request,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "system";
        try {
            PromotionResponse response = adminService.updatePromotion(id, request, actor);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PatchMapping("/{id}/toggle")
    public ResponseEntity<PromotionResponse> toggleStatus(
            @PathVariable Long id, Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "system";
        try {
            return ResponseEntity.ok(adminService.toggleStatus(id, actor));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deletePromotion(@PathVariable Long id) {
        try {
            adminService.deletePromotion(id);
            return ResponseEntity.noContent().build();
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    private User requireUser(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            throw new AccessDeniedException("authentication_required");
        }
        return userService.findByPhone(authentication.getName())
                .orElseThrow(() -> new AccessDeniedException("authentication_required"));
    }
}

