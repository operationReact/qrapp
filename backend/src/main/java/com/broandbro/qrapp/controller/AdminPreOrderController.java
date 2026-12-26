package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.dto.AdminOrderResponse;
import com.broandbro.qrapp.dto.AdminPreOrderDashboardResponse;
import com.broandbro.qrapp.dto.CreatePreOrderRequest;
import com.broandbro.qrapp.dto.MenuItemResponse;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.OrderService;
import com.broandbro.qrapp.service.UserService;
import jakarta.validation.Valid;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Admin REST endpoints for pre-order management.
 *
 * Base path: /admin/pre-orders
 * Secured by SecurityConfig: all /admin/** requires ROLE_ADMIN.
 */
@RestController
@RequestMapping("/admin/pre-orders")
@RequiredArgsConstructor
public class AdminPreOrderController {

    private final OrderService orderService;
    private final UserService userService;
    private final LocationAccessService locationAccessService;
    @org.springframework.beans.factory.annotation.Autowired
    private com.broandbro.qrapp.service.PreOrderScheduleService scheduleService;
    @org.springframework.beans.factory.annotation.Autowired
    private com.broandbro.qrapp.service.AppSettingService appSettingService;

    // ── Available items (PreOrderOnly tagged) ────────────────────────────────

    /**
     * GET /admin/pre-orders/available-items
     * Returns all menu items tagged "PreOrderOnly" — these are the only items
     * that can appear in a pre-order.
     */
    @GetMapping("/available-items")
    public ResponseEntity<List<MenuItemResponse>> availableItems(@RequestParam Long locationId, Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        locationAccessService.resolveDashboardLocationScope(user, locationId);
        return ResponseEntity.ok(orderService.getPreOrderItems(locationId));
    }

    // ── Dashboard ─────────────────────────────────────────────────────────────

    /**
     * GET /admin/pre-orders/dashboard
     * Returns summary stats and upcoming pre-order queue.
     */
    @GetMapping("/dashboard")
    public ResponseEntity<AdminPreOrderDashboardResponse> dashboard(
            @RequestParam(defaultValue = "12") int upcomingLimit,
            @RequestParam(required = false) Long locationId,
            Authentication authentication
    ) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        Optional<List<Long>> scope = locationAccessService.resolveDashboardLocationScope(user, locationId);
        return ResponseEntity.ok(orderService.getAdminPreOrderDashboard(upcomingLimit, scope));
    }

    // ── List ─────────────────────────────────────────────────────────────────

    /**
     * GET /admin/pre-orders
     * Lists all pre-orders with optional filtering.
     *
     * Query params:
     *   status         - filter by OrderStatus (e.g. PRE_ORDERED, CANCELLED)
     *   query          - text search (phone / id)
     *   scheduledFrom  - ISO datetime, e.g. 2026-06-06T00:00:00
     *   scheduledTo    - ISO datetime
     *   page, size, sort (Spring Pageable)
     */
    @GetMapping
    public ResponseEntity<Page<AdminOrderResponse>> list(
            @RequestParam Optional<String> status,
            @RequestParam Optional<String> query,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime scheduledFrom,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime scheduledTo,
            @RequestParam(required = false) Long locationId,
            Authentication authentication,
            Pageable pageable
    ) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        Optional<List<Long>> scope = locationAccessService.resolveDashboardLocationScope(user, locationId);
        return ResponseEntity.ok(orderService.getAdminPreOrders(
                status, query,
                Optional.ofNullable(scheduledFrom),
                Optional.ofNullable(scheduledTo),
                scope,
                pageable));
    }

    // ── Get single ────────────────────────────────────────────────────────────

    /**
     * GET /admin/pre-orders/{id}
     */
    @GetMapping("/{id}")
    public ResponseEntity<AdminOrderResponse> getOne(@PathVariable Long id,
                                                     @RequestParam(required = false) Long locationId,
                                                     Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        Optional<List<Long>> scope = locationAccessService.resolveDashboardLocationScope(user, locationId);
        orderService.assertOrderWithinScope(id, scope);
        return ResponseEntity.ok(orderService.getAdminOrder(id));
    }

    // ── Accept ────────────────────────────────────────────────────────────────

    /**
     * POST /admin/pre-orders/{id}/accept
     * Accepts a pre-order: PRE_ORDERED → ORDER_PLACED.
     * Body (optional): { "note": "..." }
     */
    @PostMapping("/{id}/accept")
    public ResponseEntity<AdminOrderResponse> accept(
            @PathVariable Long id,
            @RequestParam(required = false) Long locationId,
            @RequestBody(required = false) AcceptPreOrderRequest body,
            Authentication authentication
    ) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        Optional<List<Long>> scope = locationAccessService.resolveDashboardLocationScope(user, locationId);
        orderService.assertOrderWithinScope(id, scope);
        String actor = authentication.getName();
        String note = body != null ? body.getNote() : null;
        return ResponseEntity.ok(orderService.acceptPreOrder(id, note, actor));
    }

    // ── Update (status / note) ────────────────────────────────────────────────

    /**
     * PATCH /admin/pre-orders/{id}
     * Generic update (cancel, add note, etc.).
     * Uses same AdminOrderUpdateRequest as regular orders.
     */
    @PatchMapping("/{id}")
    public ResponseEntity<AdminOrderResponse> update(
            @PathVariable Long id,
            @Valid @RequestBody com.broandbro.qrapp.dto.AdminOrderUpdateRequest request,
            @RequestParam(required = false) Long locationId,
            Authentication authentication
    ) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        Optional<List<Long>> scope = locationAccessService.resolveDashboardLocationScope(user, locationId);
        orderService.assertOrderWithinScope(id, scope);
        String actor = authentication.getName();
        return ResponseEntity.ok(orderService.updateAdminOrder(id, request, actor, scope, true));
    }

    // ── Create (admin placing a pre-order on behalf of customer) ─────────────

    /**
     * POST /admin/pre-orders
     * Admin creates a pre-order on behalf of a customer.
     */
    @PostMapping
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<AdminOrderResponse> create(
            @Valid @RequestBody CreatePreOrderRequest request,
            Authentication authentication
    ) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user);
        locationAccessService.requireNonKitchenAdmin(user, request.getLocationId());
        locationAccessService.resolveDashboardLocationScope(user, request.getLocationId());
        // No online payment is initiated by this operator action. Pay at pickup only.
        if (!appSettingService.isPayAtStallEnabled(request.getLocationId())) throw new com.broandbro.qrapp.exception.OrderValidationException("PAY_AT_STALL_DISABLED", "Enable pay at stall for manual pre-orders.");
        request.setPaymentMethod(com.broandbro.qrapp.enums.PaymentMethod.PAY_AT_STALL);
        OrderService.CreateOrderResult result = orderService.createPreOrder(request, null);
        return ResponseEntity.ok(orderService.acceptPreOrder(result.order().getId(), null, authentication.getName()));
    }

    @GetMapping("/kitchen")
    public ResponseEntity<List<AdminOrderResponse>> kitchen(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate date,
            @RequestParam Long locationId, Authentication authentication) {
        User user = requireUser(authentication);
        return ResponseEntity.ok(orderService.getKitchenPreOrders(date,
                locationAccessService.resolveDashboardLocationScope(user, locationId)));
    }

    @GetMapping("/rules")
    public com.broandbro.qrapp.service.PreOrderScheduleService.Rules rules(@RequestParam Long locationId, Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        locationAccessService.resolveDashboardLocationScope(user, locationId);
        return scheduleService.schedule(locationId, null).rules();
    }

    @PatchMapping("/rules")
    public com.broandbro.qrapp.service.PreOrderScheduleService.Rules updateRules(@RequestParam Long locationId,
            @RequestBody com.broandbro.qrapp.service.PreOrderScheduleService.Rules rules, Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        locationAccessService.resolveDashboardLocationScope(user, locationId);
        return scheduleService.update(locationId, rules);
    }

    @GetMapping("/meal-periods")
    public java.util.List<com.broandbro.qrapp.service.PreOrderScheduleService.MealPeriod> mealPeriods(@RequestParam Long locationId, Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        locationAccessService.resolveDashboardLocationScope(user, locationId);
        return scheduleService.periods(locationId);
    }

    @org.springframework.web.bind.annotation.PutMapping("/meal-periods")
    public java.util.List<com.broandbro.qrapp.service.PreOrderScheduleService.MealPeriod> updateMealPeriods(@RequestParam Long locationId,
            @RequestBody java.util.List<com.broandbro.qrapp.service.PreOrderScheduleService.MealPeriod> periods, Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        locationAccessService.resolveDashboardLocationScope(user, locationId);
        return scheduleService.updatePeriods(locationId, periods);
    }

    @PatchMapping("/{id}/schedule")
    public AdminOrderResponse reschedule(@PathVariable Long id, @RequestParam Long locationId,
            @Valid @RequestBody OrderController.RescheduleRequest request, Authentication authentication) {
        User user = requireUser(authentication);
        locationAccessService.requireNonKitchenAdmin(user, locationId);
        return orderService.reschedulePreOrder(id, request.scheduledAt(), null,
                locationAccessService.resolveDashboardLocationScope(user, locationId), authentication.getName());
    }

    private User requireUser(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            throw new AccessDeniedException("authentication_required");
        }
        return userService.findByPhone(authentication.getName())
                .orElseThrow(() -> new AccessDeniedException("authentication_required"));
    }

    // ── Inner DTOs ────────────────────────────────────────────────────────────

    @Data
    public static class AcceptPreOrderRequest {
        private String note;
    }
}

