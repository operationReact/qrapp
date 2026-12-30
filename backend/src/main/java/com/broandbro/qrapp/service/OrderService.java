package com.broandbro.qrapp.service;

import com.broandbro.qrapp.exception.OrderValidationException;
import com.broandbro.qrapp.dto.AdminOrderDashboardResponse;
import com.broandbro.qrapp.dto.AdminOrderResponse;
import com.broandbro.qrapp.dto.AdminOrderUpdateRequest;
import com.broandbro.qrapp.dto.AdminPreOrderDashboardResponse;
import com.broandbro.qrapp.dto.CreateOrderRequest;
import com.broandbro.qrapp.dto.CreatePreOrderRequest;
import com.broandbro.qrapp.dto.RefundAttemptResponse;
import com.broandbro.qrapp.dto.UserOrderSummaryResponse;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.Order;
import com.broandbro.qrapp.entity.OrderItem;
import com.broandbro.qrapp.entity.OrderRefund;
import com.broandbro.qrapp.entity.OrderStatusHistory;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.enums.OrderPriority;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.enums.PaymentMethod;
import com.broandbro.qrapp.enums.ProductType;
import com.broandbro.qrapp.promotion.engine.CartContext;
import com.broandbro.qrapp.promotion.engine.CartItemContext;
import com.broandbro.qrapp.promotion.engine.EligibilityContext;
import com.broandbro.qrapp.promotion.engine.EligibilityResult;
import com.broandbro.qrapp.promotion.engine.UserContext;
import com.broandbro.qrapp.combo.service.ComboCampaignService;
import com.broandbro.qrapp.promotion.engine.rule.PromotionRuleEngine;
import com.broandbro.qrapp.promotion.entity.Promotion;
import com.broandbro.qrapp.promotion.entity.PromotionUsage;
import com.broandbro.qrapp.promotion.repository.PromotionRepository;
import com.broandbro.qrapp.promotion.repository.PromotionUsageRepository;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.repository.OrderItemRepository;
import com.broandbro.qrapp.repository.OrderRefundRepository;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.repository.OrderStatusHistoryRepository;
import com.broandbro.qrapp.repository.PaymentEventRepository;
import com.broandbro.qrapp.entity.PaymentEvent;
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import com.broandbro.qrapp.addon.entity.OrderItemAddon;
import com.broandbro.qrapp.addon.repository.OrderItemAddonRepository;
import com.broandbro.qrapp.addon.service.AddonService;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.Locale;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class OrderService {

    private static final Set<OrderStatus> LIVE_STATUSES = EnumSet.of(OrderStatus.ORDER_PLACED, OrderStatus.PREPARING, OrderStatus.READY);
    private static final Collection<PaymentMethod> COD_PAYMENT_METHODS = List.of(PaymentMethod.PAY_AT_STALL, PaymentMethod.WALLET);

    private static final String CUSTOMER_CANCEL_REASON = "Cancelled by customer";
    private static final Set<String> REFUND_PROBLEM_STATUSES = Set.of("FAILED", "MANUAL_REQUIRED");

    private final OrderRepository orderRepo;
    private final OrderRefundRepository orderRefundRepository;
    private final OrderItemRepository orderItemRepo;
    private final MenuRepository menuRepository;
    private final OrderStatusHistoryRepository orderStatusHistoryRepository;
    private final PaymentEventRepository paymentEventRepository;
    private final OrderNumberGenerator orderNumberGenerator;
    private final PricingService pricingService;
    private final PromotionRepository promotionRepository;
    private final PromotionUsageRepository promotionUsageRepository;
    private final PromotionRuleEngine promotionRuleEngine;
    private final MilestoneCouponService milestoneCouponService;
    private final com.broandbro.qrapp.repository.UserRepository userRepository;
    private final ComboCampaignService comboCampaignService;
    private final LocationAccessService locationAccessService;
    private final com.broandbro.qrapp.repository.LocationRepository locationRepository;
    private final InvoiceService invoiceService;
    private final TaxCalculationService taxCalculationService;
    private final RefundService refundService;
    private final AddonService addonService;
    private final OrderItemAddonRepository orderItemAddonRepository;
    @Autowired
    private InventoryService inventoryService;
    @Autowired(required = false)
    private com.broandbro.qrapp.mrp.MrpSaleLedger mrpSaleLedger;
    @Autowired
    private PreOrderScheduleService preOrderScheduleService;

    /**
     * Creates a new order with a human-readable, location-specific order number.
     *
     * Flow:
     * 1. Validate items and resolve order location
     * 2. Validate location has a location code
     * 3. Generate location-specific order number using pessimistic locking
     * 4. Create and persist order with immutable location code
     * 5. Persist order items
     *
     * Thread-safe order number generation happens inside this transaction.
     *
     * @param req the order creation request
     * @param user the user placing the order (optional)
     * @return the created order with location-specific order_number
     * @throws OrderValidationException if location has no location code
     * @throws RuntimeException if order number generation fails
     */
    @Transactional
    public CreateOrderResult createOrder(CreateOrderRequest req, User user) {
        // ── Guard: reject PreOrderOnly items in regular orders ──────────────
        List<Long> requestedIds = req.getItems().stream()
                .map(CreateOrderRequest.Item::getItemId)
                .toList();
        java.util.Set<Long> preOrderOnlyIds = resolvePreOrderOnlyItemIds(requestedIds);
        if (!preOrderOnlyIds.isEmpty()) {
            throw new IllegalArgumentException(
                "Item(s) " + preOrderOnlyIds + " are only available as pre-orders. " +
                "Please use the pre-order flow to schedule them.");
        }

        // ── Validate location (if provided by frontend) ───────────────────────
        Location requestedLocation = null;
        if (req.getLocationId() != null) {
            requestedLocation = locationRepository.findById(req.getLocationId())
                    .orElseThrow(() -> new IllegalArgumentException("Location not found: " + req.getLocationId()));
            
            // If user is provided, validate they have access to this location
            if (user != null) {
                locationAccessService.requireLocationAccess(user, req.getLocationId());
            }
            log.info("[createOrder] Location provided by frontend: id={}, name={}", 
                requestedLocation.getId(), requestedLocation.getName());
        }

        LocalDateTime now = BusinessTime.now();
        Order order = new Order();
        order.setPhone(user != null ? user.getPhone() : req.getPhone());
        order.setUserId(user != null ? user.getId() : null);
        order.setStatus(OrderStatus.ORDER_PLACED);
        // CRITICAL: Payment status is PENDING at order creation.
        // Order will NOT appear in Kitchen Queue until paymentStatus = PAID (or WALLET/PAY_AT_STALL with PENDING).
        // This is enforced by OrderService.getLiveOrders() which calls findKitchenEligibleOrdersByStatusIn...
        order.setPaymentStatus("PENDING");
        order.setPaymentMethod(req.getPaymentMethod() != null ? req.getPaymentMethod() : PaymentMethod.RAZORPAY);
        order.setCreatedAt(now);
        order.setLastStatusChangedAt(now);
        order.setPriority(OrderPriority.NORMAL);

        // ── Step 1a: pre-compute all item snapshots BEFORE any DB save ──────────
        // Build (item, snapshot) pairs so we can sum up totals first
        List<Object[]> itemSnaps = new java.util.ArrayList<>(); // [CreateOrderRequest.Item, OrderItemSnapshot]
        List<AddonService.AddonSelection> addonSelections = new ArrayList<>(); // aligned with itemSnaps
        java.math.BigDecimal subtotal = java.math.BigDecimal.ZERO;

        for (CreateOrderRequest.Item i : req.getItems()) {
            MenuItem menuItem = menuRepository.findById(i.getItemId())
                    .orElseThrow(() -> new RuntimeException("MenuItem not found: " + i.getItemId()));
            CartCheckService.requireOnSale(menuItem);

            // ── Validate menu item belongs to requested location (if provided) ───
            if (requestedLocation != null && menuItem.getLocation() != null) {
                if (!requestedLocation.getId().equals(menuItem.getLocation().getId())) {
                    throw new IllegalArgumentException(
                        "Menu item '" + menuItem.getName() + "' does not belong to location '" + 
                        requestedLocation.getName() + "'. Cannot add items from different locations to same order.");
                }
            }
            if (order.getLocation() != null && menuItem.getLocation() != null
                    && !order.getLocation().getId().equals(menuItem.getLocation().getId())) {
                throw new IllegalArgumentException(
                        "All order items must belong to the same location");
            }
            
            // Scope the order to the location of its items (menu is location-owned).
            if (order.getLocation() == null && menuItem.getLocation() != null) {
                order.setLocation(menuItem.getLocation());
            }
            Long vendorId = menuItem.getVendor() != null ? menuItem.getVendor().getId() : null;
            AddonService.AddonSelection addons = resolveAddons(menuItem, i);
            PricingService.OrderItemSnapshot snap = pricingService.createSnapshot(
                    i.getItemId(), vendorId, i.getQuantity(), addons.unitDelta());
            itemSnaps.add(new Object[]{i, snap});
            addonSelections.add(addons);
            subtotal = subtotal.add(snap.lineTotal());
        }

        // ── Validate all items come from the same location ──────────────────────
        // Extract the location from the first menu item (after all items are loaded)
        // and verify consistency
        if (order.getLocation() == null) {
            MenuItem firstItem = menuRepository.findById(req.getItems().get(0).getItemId())
                    .orElseThrow(() -> new RuntimeException("MenuItem not found"));
            order.setLocation(firstItem.getLocation());
        }
        
        // If frontend provided a location, it must match the order's resolved location
        if (requestedLocation != null && order.getLocation() != null) {
            if (!requestedLocation.getId().equals(order.getLocation().getId())) {
                throw new IllegalArgumentException(
                    "Order location mismatch: requested=" + requestedLocation.getId() + 
                    " but items belong to location=" + order.getLocation().getId());
            }
        }

        // ── Step 1b: validate location and extract location code ─────────────────
        // Every order must have a location before we generate the order number
        log.info("[createOrder] DEBUG: order.getLocation()={}", order.getLocation());
        if (order.getLocation() == null) {
            log.error("[createOrder] REJECT: Order has no location");
            throw new OrderValidationException("LOCATION_REQUIRED", "Order must have a location");
        }
        
        Location resolvedLocation = order.getLocation();
        log.info("[createOrder] DEBUG: Location resolved - id={}, name={}, code={}", 
            resolvedLocation.getId(), resolvedLocation.getName(), resolvedLocation.getCode());
        
        String locationCode = resolvedLocation.getCode();
        log.info("[createOrder] DEBUG: Extracted locationCode={}", locationCode);
        
        if (locationCode == null || locationCode.isBlank()) {
            log.error("[createOrder] REJECT: Location has no code. Location id={} name='{}'", 
                resolvedLocation.getId(), resolvedLocation.getName());
            throw new OrderValidationException(
                "LOCATION_CODE_MISSING",
                "Location '" + resolvedLocation.getName() + "' has no location code. " +
                "Location code is required to generate the order number."
            );
        }

        // ── Step 1c: Generate location-specific order number with pessimistic locking
        log.info("[createOrder] DEBUG: About to generateOrderNumber with locationCode={}, date={}", 
            locationCode, now.toLocalDate());
        String orderNumber = orderNumberGenerator.generateOrderNumber(locationCode, now.toLocalDate());
        log.info("[createOrder] DEBUG: Generated orderNumber={}", orderNumber);
        
        order.setOrderNumber(orderNumber);
        order.setLocationCode(locationCode); // Store immutable location code snapshot
        log.info("[createOrder] DEBUG: Set order.orderNumber={}, order.locationCode={}", 
            order.getOrderNumber(), order.getLocationCode());

        // ── Step 2: set order-level totals before the first (only) save ─────────
        java.math.BigDecimal couponDiscount = java.math.BigDecimal.ZERO;

        // The code they entered, or the best offer that needs none. A combo they built comes before a no-code offer.
        AppliedOffer offer = hasCode(req.getPromotionCode())
                ? codeOffer(req.getPromotionCode(), req.getItems(), user, subtotal, resolvedLocation.getId())
                : req.getByocCampaignId() == null ? automaticOffer(req.getItems(), user, subtotal, resolvedLocation.getId()) : null;
        if (offer != null) {
            couponDiscount = offer.discount();
            order.setCouponCode(offer.reference());
            order.setCouponDiscount(couponDiscount);
        }

        // Apply BYOC combo discount if no promotion code was used
        if (couponDiscount.compareTo(java.math.BigDecimal.ZERO) == 0
                && req.getByocCampaignId() != null) {
            java.util.List<com.broandbro.qrapp.promotion.engine.CartItemContext> cartItems =
                    new java.util.ArrayList<>();
            for (CreateOrderRequest.Item i : req.getItems()) {
                MenuItem mi = menuRepository.findById(i.getItemId()).orElse(null);
                Long catId = (mi != null && mi.getCategory() != null) ? mi.getCategory().getId() : null;
                java.math.BigDecimal unitPrice = pricingService.getCurrentSellingPrice(i.getItemId());
                cartItems.add(new com.broandbro.qrapp.promotion.engine.CartItemContext(
                        i.getItemId(), catId, i.getQuantity(), unitPrice));
            }
            com.broandbro.qrapp.promotion.engine.CartContext byocCart =
                    new com.broandbro.qrapp.promotion.engine.CartContext(null, subtotal, java.math.BigDecimal.ZERO, cartItems);
            try {
                com.broandbro.qrapp.combo.dto.campaign.ComboCartEvaluationResponse evalResp =
                        comboCampaignService.evaluateCart(byocCart);
                if (evalResp.bestDiscountAmount() != null
                        && evalResp.bestDiscountAmount().compareTo(java.math.BigDecimal.ZERO) > 0) {
                    couponDiscount = evalResp.bestDiscountAmount();
                    order.setCouponCode("BYOC_" + req.getByocCampaignId());
                    order.setCouponDiscount(couponDiscount);
                    log.info("BYOC discount ₹{} applied from campaign {} on order {}",
                            couponDiscount, req.getByocCampaignId(), orderNumber);
                }
            } catch (Exception ex) {
                log.warn("BYOC evaluation failed (non-fatal): {}", ex.getMessage());
            }
        }
        List<TaxCalculationService.TaxCalculationResult> adjustedTaxes =
                calculateDiscountedTaxes(itemSnaps, couponDiscount);
        java.math.BigDecimal tax = itemSnaps.stream()
                .map(pair -> adjustedTaxes.get(itemSnaps.indexOf(pair)).totalTax())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        for (int index = 0; index < itemSnaps.size(); index++) {
            Object[] pair = itemSnaps.get(index);
            itemSnaps.set(index, new Object[]{pair[0], pair[1], adjustedTaxes.get(index)});
        }
        BigDecimal baseSubtotal = itemSnaps.stream()
                .map(pair -> ((PricingService.OrderItemSnapshot) pair[1]).lineTotal())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal inclusiveGrandTotal = adjustedTaxes.stream()
                .map(TaxCalculationService.TaxCalculationResult::totalAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        order.setSubtotal(baseSubtotal);
        order.setTax(MoneyService.amount(tax));
        // Menu prices and adjusted item totals already include GST.
        order.setGrandTotal(MoneyService.amount(inclusiveGrandTotal));
        CartCheckService.requireAgreedTotal(req.getExpectedTotal(), order.getGrandTotal());

        // ── Step 3: single save — order persisted with correct totals + gets ID ─
        log.info("[createOrder] DEBUG: Before orderRepo.save() - orderNumber={}, locationCode={}, locationId={}", 
            order.getOrderNumber(), order.getLocationCode(), order.getLocation() != null ? order.getLocation().getId() : null);
        
        order = orderRepo.save(order);
        
        log.info("[createOrder] DEBUG: After orderRepo.save() - orderId={}, orderNumber={}, locationCode={}", 
            order.getId(), order.getOrderNumber(), order.getLocationCode());
        
        recordStatusHistory(order.getId(), null, OrderStatus.ORDER_PLACED, "Order created", "SYSTEM", now);

        // Record promotion usage (after order gets its ID)
        if (offer != null) recordPromotionUsage(offer, user, order, subtotal);

        // ── Milestone coupon check ─────────────────────────────────────────────
        // Runs in a separate transaction — a failure here never rolls back the order
        java.util.List<String> awardedCoupons = java.util.List.of();
        if (user != null) {
            awardedCoupons = milestoneCouponService.checkAndAwardMilestones(user, order.getGrandTotal());
            if (!awardedCoupons.isEmpty()) {
                log.info("Milestone coupons awarded for order {}: {}", order.getId(), awardedCoupons);
            }
        }

        // ── Step 4: persist order items ──────────────────────────────────────────
        for (int index = 0; index < itemSnaps.size(); index++) {
            Object[] pair = itemSnaps.get(index);
            CreateOrderRequest.Item i   = (CreateOrderRequest.Item) pair[0];
            PricingService.OrderItemSnapshot snap = (PricingService.OrderItemSnapshot) pair[1];
            TaxCalculationService.TaxCalculationResult adjustedTax =
                    (TaxCalculationService.TaxCalculationResult) pair[2];
            OrderItem oi = new OrderItem();
            oi.setOrderId(order.getId());
            oi.setItemId(i.getItemId());
            oi.setQuantity(i.getQuantity());
            // Optional analytics metadata must never affect order price or eligibility.
            String reference = i.getRecommendationReference();
            if(reference != null && reference.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"))
                oi.setRecommendationReference(reference.toLowerCase(Locale.ROOT));
            oi.setSellingPriceSnapshot(snap.sellingPriceSnapshot());
            oi.setCostPriceSnapshot(snap.costPriceSnapshot());
            oi.setProfitSnapshot(snap.profitSnapshot());
            oi.setLineTotal(adjustedTax.totalAmount());
            applyTaxSnapshot(oi, snap, adjustedTax,
                    snap.lineTotal().subtract(adjustedTax.taxableAmount()));
            OrderItem savedItem = orderItemRepo.save(oi);
            persistAddonSnapshots(savedItem.getId(), addonSelections.get(index));
            MenuItem orderedItem = menuRepository.findById(i.getItemId()).orElseThrow();
            if (orderedItem.getProductType() == ProductType.RETAIL_PRODUCT) {
                inventoryService.deductInventory(i.getItemId(), (long) i.getQuantity(),
                        order.getOrderNumber());
                if (mrpSaleLedger != null) mrpSaleLedger.capture(orderedItem, savedItem);
            }
        }
        invoiceService.createIfAbsent(order);

        return new CreateOrderResult(order, awardedCoupons);
    }

    private AddonService.AddonSelection resolveAddons(MenuItem menuItem, CreateOrderRequest.Item i) {
        Long locationId = menuItem.getLocation() != null ? menuItem.getLocation().getId() : null;
        if (locationId == null) {
            if (i.getOptionIds() != null && !i.getOptionIds().isEmpty()) {
                throw new IllegalArgumentException("Add-ons are not available for item " + menuItem.getId());
            }
            return AddonService.AddonSelection.NONE;
        }
        return addonService.resolveSelection(locationId, menuItem.getId(), i.getOptionIds());
    }

    private void persistAddonSnapshots(Long orderItemId, AddonService.AddonSelection selection) {
        if (selection.options().isEmpty()) return;
        orderItemAddonRepository.saveAll(selection.options().stream()
                .map(s -> OrderItemAddon.builder()
                        .orderItemId(orderItemId)
                        .optionId(s.optionId())
                        .groupName(s.groupName())
                        .optionName(s.optionName())
                        .priceDelta(s.priceDelta())
                        .build())
                .toList());
    }

    private void applyTaxSnapshot(OrderItem item, PricingService.OrderItemSnapshot snapshot,
                                  TaxCalculationService.TaxCalculationResult tax,
                                  BigDecimal discountAmount) {
        item.setUnitBasePrice(snapshot.sellingPriceSnapshot());
        item.setGrossBaseAmount(snapshot.lineTotal());
        item.setDiscountAmount(MoneyService.amount(discountAmount));
        item.setTaxableAmount(tax.taxableAmount());
        item.setGstRate(tax.gstRate());
        item.setCgstRate(tax.cgstRate());
        item.setCgstAmount(tax.cgstAmount());
        item.setSgstRate(tax.sgstRate());
        item.setSgstAmount(tax.sgstAmount());
        item.setIgstRate(tax.igstRate());
        item.setIgstAmount(tax.igstAmount());
        item.setTotalTax(tax.totalTax());
        item.setUnitCustomerPrice(MoneyService.amount(tax.totalAmount()
                .divide(BigDecimal.valueOf(Math.max(1, item.getQuantity())), 8, MoneyService.ROUNDING)));
        item.setTotalCustomerPrice(tax.totalAmount());
        item.setTaxProfileId(snapshot.taxProfileId());
        item.setHsnSac(snapshot.hsnSac());
    }

    private List<TaxCalculationService.TaxCalculationResult> calculateDiscountedTaxes(
            List<Object[]> itemSnaps, BigDecimal discount) {
        BigDecimal totalBase = itemSnaps.stream()
                .map(pair -> ((PricingService.OrderItemSnapshot) pair[1]).lineTotal())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal remainingDiscount = MoneyService.amount(discount);
        List<TaxCalculationService.TaxCalculationResult> results = new ArrayList<>();
        for (int index = 0; index < itemSnaps.size(); index++) {
            PricingService.OrderItemSnapshot snapshot =
                    (PricingService.OrderItemSnapshot) itemSnaps.get(index)[1];
            BigDecimal share = index == itemSnaps.size() - 1 || totalBase.signum() == 0
                    ? remainingDiscount
                    : MoneyService.amount(discount.multiply(snapshot.lineTotal())
                    .divide(totalBase, 8, MoneyService.ROUNDING));
            remainingDiscount = remainingDiscount.subtract(share);
            BigDecimal discountedBase = snapshot.lineTotal().subtract(share).max(BigDecimal.ZERO);
            results.add(pricingService.calculateDiscountedTax(snapshot, discountedBase));
        }
        return results;
    }

    /** Wraps the created order together with any milestone coupons awarded during this order. */
    public record CreateOrderResult(Order order, java.util.List<String> awardedCoupons) {}

    @Transactional(readOnly = true)
    public List<UserOrderSummaryResponse> getOrdersForUser(User user) {
        Map<Long, Order> orderMap = new LinkedHashMap<>();

        if (user.getId() != null) {
            orderRepo.findAllByUserIdOrderByCreatedAtDescIdDesc(user.getId())
                    .forEach(order -> orderMap.put(order.getId(), order));
        }

        if (user.getPhone() != null && !user.getPhone().isBlank()) {
            orderRepo.findAllByPhoneOrderByCreatedAtDescIdDesc(user.getPhone())
                    .forEach(order -> orderMap.putIfAbsent(order.getId(), order));
        }

        List<Order> orders = orderMap.values().stream()
                .sorted(Comparator.comparing(Order::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Order::getId, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        if (orders.isEmpty()) {
            return List.of();
        }

        List<Long> orderIds = orders.stream().map(Order::getId).filter(Objects::nonNull).toList();
        List<OrderItem> orderItems = orderIds.isEmpty() ? List.of() : orderItemRepo.findAllByOrderIdIn(orderIds);

        Map<Long, List<OrderItem>> itemsByOrderId = orderItems.stream()
                .collect(Collectors.groupingBy(OrderItem::getOrderId));

        Set<Long> menuIds = orderItems.stream()
                .map(OrderItem::getItemId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());

        Map<Long, MenuItem> menuById = menuIds.isEmpty()
                ? Map.of()
                : menuRepository.findAllById(menuIds).stream()
                .collect(Collectors.toMap(MenuItem::getId, item -> item));

        Map<Long, List<OrderRefund>> refundsByOrderId = orderIds.isEmpty()
                ? Map.of()
                : orderRefundRepository.findAllByOrderIdInOrderByIdDesc(orderIds).stream()
                .collect(Collectors.groupingBy(OrderRefund::getOrderId));

        List<UserOrderSummaryResponse> response = new ArrayList<>();
        for (Order order : orders) {
            UserOrderSummaryResponse summary = new UserOrderSummaryResponse();
            summary.setId(order.getId());
            summary.setLocationId(order.getLocation() != null ? order.getLocation().getId() : null);
            summary.setLocationName(order.getLocation() != null ? order.getLocation().getName() : null);
            summary.setOrderNumber(order.getOrderNumber());
            summary.setStatus(order.getStatus());
            summary.setPaymentStatus(order.getPaymentStatus());
            summary.setCreatedAt(order.getCreatedAt());
            summary.setScheduledAt(order.getScheduledAt());
            summary.setPreOrder(order.isPreOrder());
            summary.setInvoiceAvailable(order.getId() != null && order.getGrandTotal() != null);
            summary.setCancellable(isCustomerCancellable(order));
            summary.setRefundStatus(order.getRefundStatus());
            summary.setRefundAmount(order.getRefundAmount());
            summary.setRefundReference(order.getRefundReference());
            List<OrderRefund> orderRefunds = refundsByOrderId.getOrDefault(order.getId(), List.of());
            summary.setRefunds(orderRefunds.stream().map(OrderService::toRefundAttempt).toList());
            if (!orderRefunds.isEmpty()) {
                OrderRefund latestRefund = orderRefunds.get(0);
                summary.setRefundRequestedAt(latestRefund.getCreatedAt());
                summary.setRefundCompletedAt(latestRefund.getCompletedAt());
            }
            summary.setCancelledAt(order.getCancelledAt());
            summary.setCancelReason(order.getCancelReason());
            summary.setPaymentMethod(order.getPaymentMethod() != null ? order.getPaymentMethod().name() : null);

            double total = 0;
            List<UserOrderSummaryResponse.ItemSummary> itemSummaries = new ArrayList<>();
            for (OrderItem orderItem : itemsByOrderId.getOrDefault(order.getId(), List.of())) {
                MenuItem menuItem = menuById.get(orderItem.getItemId());
                UserOrderSummaryResponse.ItemSummary itemSummary = new UserOrderSummaryResponse.ItemSummary();
                itemSummary.setItemId(orderItem.getItemId());
                itemSummary.setQuantity(orderItem.getQuantity());
                if (menuItem != null) {
                    itemSummary.setName(menuItem.getName());
                    // Use immutable snapshot price; fall back to current price for legacy rows
                    double unitPrice = orderItem.getUnitCustomerPrice() != null
                            ? orderItem.getUnitCustomerPrice().doubleValue()
                            : orderItem.getSellingPriceSnapshot() != null
                            ? orderItem.getSellingPriceSnapshot().doubleValue()
                            : pricingService.getCurrentSellingPrice(menuItem.getId()).doubleValue();
                    itemSummary.setPrice(unitPrice);
                    itemSummary.setImageUrl(menuItem.getImageUrl());
                    itemSummary.setIsVeg(menuItem.getIsVeg());
                    total += unitPrice * orderItem.getQuantity();
                }
                itemSummaries.add(itemSummary);
            }

            summary.setItems(itemSummaries);
            summary.setTotal(order.getGrandTotal() != null ? order.getGrandTotal().doubleValue() : total);
            response.add(summary);
        }

        return response;
    }

    /**
     * Converts the final persisted order total to Razorpay's smallest currency
     * unit. The caller must provide the already-discounted grand total.
     */
    public int calculateAmountForOrder(BigDecimal grandTotal) {
        if (grandTotal == null || grandTotal.compareTo(BigDecimal.ZERO) <= 0) return 0;
        return grandTotal.setScale(2, RoundingMode.HALF_UP)
                .movePointRight(2)
                .intValueExact();
    }

    @Transactional(readOnly = true)
    public Page<AdminOrderResponse> getAdminOrders(Optional<String> status,
                                                   Optional<String> paymentStatus,
                                                   Optional<String> refundStatus,
                                                   Optional<String> query,
                                                   boolean liveOnly,
                                                   Optional<List<Long>> locationScope,
                                                   Optional<LocalDate> fromDate,
                                                   Optional<LocalDate> toDate,
                                                   Optional<String> dateField,
                                                   Pageable pageable) {
        // Pre-orders are managed exclusively via /admin/pre-orders — exclude them here
        Specification<Order> specification = (root, cq, cb) -> cb.isFalse(root.get("preOrder"));

        Specification<Order> locationSpec = locationScopeSpec(locationScope);
        if (locationSpec != null) {
            specification = specification.and(locationSpec);
        }

        // Cancellation views filter by when the order was cancelled; everything else keeps the placed-date default.
        String rangeField = "cancelledAt".equalsIgnoreCase(dateField.orElse("")) ? "cancelledAt" : "createdAt";
        if (fromDate.isPresent()) {
            LocalDateTime start = fromDate.get().atStartOfDay();
            specification = specification.and((root, cq, cb) -> cb.greaterThanOrEqualTo(root.get(rangeField), start));
        }

        if (toDate.isPresent()) {
            LocalDateTime endExclusive = toDate.get().plusDays(1).atStartOfDay();
            specification = specification.and((root, cq, cb) -> cb.lessThan(root.get(rangeField), endExclusive));
        }

        if (status.isPresent() && !status.get().isBlank()) {
            OrderStatus parsedStatus = parseStatus(status.get());
            specification = specification.and((root, cq, cb) -> cb.equal(root.get("status"), parsedStatus));
        }

        if (paymentStatus.isPresent() && !paymentStatus.get().isBlank()) {
            String normalizedPaymentStatus = paymentStatus.get().trim().toUpperCase(Locale.ROOT);
            specification = specification.and((root, cq, cb) -> cb.equal(cb.upper(root.get("paymentStatus")), normalizedPaymentStatus));
        }

        if (refundStatus.isPresent() && !refundStatus.get().isBlank()) {
            String normalizedRefundStatus = refundStatus.get().trim().toUpperCase(Locale.ROOT);
            specification = specification.and((root, cq, cb) -> cb.equal(cb.upper(root.get("refundStatus")), normalizedRefundStatus));
        }

        if (liveOnly) {
            specification = specification.and((root, cq, cb) -> root.get("status").in(LIVE_STATUSES));
        }

        if (query.isPresent() && !query.get().isBlank()) {
            specification = specification.and(matchesQuery(query.get()));
        }

        Pageable effectivePageable = sanitizePageable(pageable);
        Page<Order> page = orderRepo.findAll(specification, effectivePageable);
        List<AdminOrderResponse> content = buildAdminOrderResponses(page.getContent());
        return new PageImpl<>(content, effectivePageable, page.getTotalElements());
    }

    @Transactional(readOnly = true)
    public List<AdminOrderResponse> getLiveOrders(int limit, Optional<List<Long>> locationScope) {
        int safeLimit = Math.max(1, Math.min(30, limit));
        // Explicitly exclude pre-orders — they are managed via the pre-orders admin page only
        // CRITICAL: Only kitchen-eligible orders (PAID or PAY_AT_STALL/WALLET with PENDING status)
        if (locationScope.isEmpty()) {
            return buildAdminOrderResponses(
                    orderRepo.findKitchenEligibleOrdersByStatusInOrderByCreatedAtAscIdAsc(
                            LIVE_STATUSES, COD_PAYMENT_METHODS, PageRequest.of(0, safeLimit)));
        }
        List<Long> ids = locationScope.get();
        if (ids.isEmpty()) {
            return List.of();
        }
        return buildAdminOrderResponses(
                orderRepo.findKitchenEligibleOrdersByStatusInAndLocationIdInOrderByCreatedAtAscIdAsc(
                        LIVE_STATUSES, ids, COD_PAYMENT_METHODS, PageRequest.of(0, safeLimit)));
    }

    /** Counts orders in the given statuses that the kitchen queue would show (same rule as getLiveOrders). */
    private long countKitchenEligible(Collection<OrderStatus> statuses, List<Long> locationIds) {
        return locationIds == null
                ? orderRepo.countKitchenEligibleByStatusIn(statuses, COD_PAYMENT_METHODS)
                : orderRepo.countKitchenEligibleByStatusInAndLocationIdIn(statuses, locationIds, COD_PAYMENT_METHODS);
    }

    @Transactional(readOnly = true)
    public AdminOrderDashboardResponse getAdminDashboard(int liveLimit, Optional<List<Long>> locationScope) {
        // Exclude pre-orders — they have their own dashboard
        AdminOrderDashboardResponse response = new AdminOrderDashboardResponse();

        // A scoped user with no accessible locations sees an empty dashboard.
        if (locationScope.isPresent() && locationScope.get().isEmpty()) {
            response.setLiveOrdersQueue(List.of());
            response.setAttentionOrders(List.of());
            return response;
        }

        List<Long> ids = locationScope.orElse(null);

        response.setTotalOrders(ids == null
                ? orderRepo.countByPreOrderFalse()
                : orderRepo.countByPreOrderFalseAndLocationIdIn(ids));
        response.setPlacedOrders(countKitchenEligible(List.of(OrderStatus.ORDER_PLACED), ids));
        response.setPreparingOrders(countKitchenEligible(List.of(OrderStatus.PREPARING), ids));
        response.setReadyOrders(countKitchenEligible(List.of(OrderStatus.READY), ids));
        response.setLiveOrders(countKitchenEligible(LIVE_STATUSES, ids));
        response.setPaidOrders(ids == null
                ? orderRepo.countByPaymentStatusIgnoreCaseAndPreOrderFalse("PAID")
                : orderRepo.countByPaymentStatusIgnoreCaseAndPreOrderFalseAndLocationIdIn("PAID", ids));

        LocalDate today = BusinessTime.today();
        LocalDateTime todayStart = today.atStartOfDay();
        LocalDateTime tomorrowStart = today.plusDays(1).atStartOfDay();
        response.setCompletedToday(ids == null
                ? orderRepo.countByCompletedAtGreaterThanEqualAndCompletedAtLessThanAndPreOrderFalse(todayStart, tomorrowStart)
                : orderRepo.countByCompletedAtGreaterThanEqualAndCompletedAtLessThanAndPreOrderFalseAndLocationIdIn(todayStart, tomorrowStart, ids));

        double averageFulfillment = Optional.ofNullable(ids == null
                        ? orderRepo.averageFulfillmentMinutes(todayStart, tomorrowStart)
                        : orderRepo.averageFulfillmentMinutesForLocations(todayStart, tomorrowStart, ids))
                .orElse(0.0);
        response.setAverageFulfillmentMinutes(Math.round(averageFulfillment * 10.0) / 10.0);

        List<AdminOrderResponse> liveOrders = getLiveOrders(liveLimit, locationScope);
        response.setLiveOrdersQueue(liveOrders);
        response.setDelayedOrders(ids == null
                ? orderRepo.countDelayedLiveOrders()
                : orderRepo.countDelayedLiveOrdersForLocations(ids));
        response.setAttentionOrders(liveOrders.stream()
                .filter(order -> order.isDelayed() || order.getStatus() == OrderStatus.READY)
                .limit(6)
                .toList());
        return response;
    }

    @Transactional(readOnly = true)
    public AdminOrderResponse getAdminOrder(Long orderId) {
        Order order = orderRepo.findById(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
        return buildAdminOrderResponses(List.of(order)).stream().findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
    }

    /**
     * Ensures the given order belongs to a location the caller is allowed to see.
     * A no-op for SUPER_ADMIN "All Locations" scope (empty Optional).
     */
    @Transactional(readOnly = true)
    public void assertOrderWithinScope(Long orderId, Optional<List<Long>> locationScope) {
        if (locationScope == null || locationScope.isEmpty()) {
            return;
        }
        Order order = orderRepo.findById(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
        assertOrderWithinScope(order, locationScope);
    }

    private void assertOrderWithinScope(Order order, Optional<List<Long>> locationScope) {
        if (locationScope == null || locationScope.isEmpty()) {
            return;
        }
        List<Long> ids = locationScope.get();
        Long locationId = order.getLocation() != null ? order.getLocation().getId() : null;
        if (locationId == null || !ids.contains(locationId)) {
            throw new AccessDeniedException("location_access_denied");
        }
    }

    @Transactional
    public void updateOrderStatus(Long orderId, OrderStatus status) {
        AdminOrderUpdateRequest request = new AdminOrderUpdateRequest();
        request.setStatus(status.name());
        updateAdminOrder(orderId, request, "SYSTEM");
    }

    @Transactional
    public AdminOrderResponse updateAdminOrder(Long orderId, AdminOrderUpdateRequest request, String actor) {
        return updateAdminOrder(orderId, request, actor, Optional.empty());
    }

    /** For somebody who cannot take money: an unpaid order is not handed over. */
    @Transactional
    public AdminOrderResponse updateAdminOrder(Long orderId, AdminOrderUpdateRequest request, String actor, Optional<List<Long>> locationScope) {
        return updateAdminOrder(orderId, request, actor, locationScope, false);
    }

    @Transactional
    public AdminOrderResponse updateAdminOrder(Long orderId,
                                               AdminOrderUpdateRequest request,
                                               String actor,
                                               Optional<List<Long>> locationScope,
                                               boolean takesPayment) {
        Order order = orderRepo.findByIdForUpdate(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
        assertOrderWithinScope(order, locationScope);
        boolean hasStatusChange = request != null && request.getStatus() != null && !request.getStatus().isBlank();
        boolean hasNoteChange = request != null && request.getAdminNote() != null;
        boolean hasPaymentStatusChange = request != null && request.getPaymentStatus() != null && !request.getPaymentStatus().isBlank();
        if (!hasStatusChange && !hasNoteChange && !hasPaymentStatusChange) {
            throw new IllegalArgumentException("Nothing to update for the order");
        }

        String normalizedActor = trimToNull(actor);
        // As exact as the database keeps it, so the hand over and its payment can be matched later.
        LocalDateTime now = BusinessTime.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
        OrderStatus previousStatus = order.getStatus();
        OrderStatus nextStatus = previousStatus;
        String previousPaymentStatus = order.getPaymentStatus();
        String nextPaymentStatus = previousPaymentStatus;

        if (hasStatusChange) {
            nextStatus = parseStatus(request.getStatus());
            if (!previousStatus.equals(nextStatus)) {
                // Pay at stall: the customer pays when collecting, so collected means paid.
                boolean paidOnCollection = takesPayment && nextStatus == OrderStatus.COMPLETED
                        && order.getPaymentMethod() == PaymentMethod.PAY_AT_STALL && "PENDING".equalsIgnoreCase(previousPaymentStatus);
                // A wrong tap taken back takes that payment back too, but not one recorded before the hand over.
                boolean collectionUndone = previousStatus == OrderStatus.COMPLETED && nextStatus == OrderStatus.READY
                        && order.getPaymentMethod() == PaymentMethod.PAY_AT_STALL && "PAID".equalsIgnoreCase(previousPaymentStatus)
                        && order.getCompletedAt() != null
                        && paymentEventRepository.existsByOrderIdAndNewStatusAndCreatedAt(orderId, "PAID", order.getCompletedAt());
                if (paidOnCollection) order.setPaymentStatus("PAID");
                if (collectionUndone) order.setPaymentStatus("PENDING");
                if (paidOnCollection || collectionUndone) {
                    recordPaymentEvent(orderId, previousPaymentStatus, order.getPaymentStatus(), order.getGrandTotal(), order.getPaymentMethod(), normalizedActor, now);
                }
                // Pass reason for transition validation (required for corrective transitions)
                validateTransition(previousStatus, nextStatus, order, trimToNull(request.getReason()));
                order.setStatus(nextStatus);
                order.setLastStatusChangedAt(now);
                if (nextStatus == OrderStatus.PREPARING && order.getStartedAt() == null) {
                    order.setStartedAt(now);
                }
                if (nextStatus == OrderStatus.READY) {
                    order.setReadyAt(now);
                }
                if (nextStatus == OrderStatus.COMPLETED) {
                    order.setCompletedAt(now);
                }
                tickItems(orderId, nextStatus, now);
                if (nextStatus == OrderStatus.CANCELLED) {
                    restoreRetailInventory(order);
                    order.setCancelledAt(now);
                    order.setCancelledBy(normalizedActor);
                    order.setCancelReason(trimToNull(request.getReason()));
                    refundService.initiateCancellationRefund(order, now);
                }
            }

        }

        if (hasPaymentStatusChange) {
            String normalized = request.getPaymentStatus().trim().toUpperCase();
            if (!normalized.equals("PAID") && !normalized.equals("PENDING") && !normalized.equals("FAILED")) {
                throw new IllegalArgumentException("Invalid paymentStatus: " + request.getPaymentStatus());
            }

            nextPaymentStatus = normalized;
            order.setPaymentStatus(normalized);
        }

        if (hasNoteChange) {
            order.setAdminNote(trimToNull(request.getAdminNote()));
        }

        if (normalizedActor != null) {
            order.setAssignedAdmin(normalizedActor);
        }

        orderRepo.save(order);

        if (hasStatusChange && !previousStatus.equals(nextStatus)) {
            recordStatusHistory(order.getId(), previousStatus, nextStatus, trimToNull(request.getAdminNote()), 
                    normalizedActor, now, trimToNull(request.getReason()), null, "STATUS_CHANGE");
            if (nextStatus == OrderStatus.READY) {
                //whatsappService.sendOrderReady(order.getPhone(), order.getId());
            }
        }

        if (hasPaymentStatusChange && !previousPaymentStatus.equals(nextPaymentStatus)) {
            recordPaymentEvent(order.getId(), previousPaymentStatus, nextPaymentStatus, 
                    order.getGrandTotal(), order.getPaymentMethod(), normalizedActor, now);
        }

        return buildAdminOrderResponses(List.of(order)).stream().findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
    }

    /** A finished order has every item finished; an order sent back starts its items again. */
    private void tickItems(Long orderId, OrderStatus status, LocalDateTime now) {
        boolean finished = status == OrderStatus.READY || status == OrderStatus.COMPLETED;
        if (!finished && status != OrderStatus.PREPARING && status != OrderStatus.ORDER_PLACED) return;
        List<OrderItem> changed = orderItemRepo.findAllByOrderId(orderId).stream()
                .filter(item -> (item.getReadyAt() != null) != finished).toList();
        changed.forEach(item -> item.setReadyAt(finished ? now : null));
        orderItemRepo.saveAll(changed);
    }

    /** The kitchen ticks one item of an order it is making, or takes the tick back. The order itself stays as it is. */
    @Transactional
    public AdminOrderResponse setItemReady(Long orderId, Long lineId, boolean ready, Optional<List<Long>> locationScope) {
        Order order = orderRepo.findByIdForUpdate(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
        assertOrderWithinScope(order, locationScope);
        if (order.getStatus() != OrderStatus.PREPARING) {
            throw new OrderValidationException("ORDER_NOT_COOKING", "Items can be ticked off only while the order is being prepared.");
        }
        OrderItem item = orderItemRepo.findById(lineId).filter(line -> orderId.equals(line.getOrderId()))
                .orElseThrow(() -> new IllegalArgumentException("Item not found in this order"));
        if ((item.getReadyAt() != null) != ready) {
            item.setReadyAt(ready ? BusinessTime.now() : null);
            orderItemRepo.save(item);
        }
        return buildAdminOrderResponses(List.of(order)).get(0);
    }

    /**
     * Customer self-cancel: only for their own order, and only until the kitchen starts
     * preparing it (see {@link #isCustomerCancellable(Order)}).
     */
    @Transactional
    public Order cancelOrderByCustomer(Long orderId, User user) {
        Order order = orderRepo.findByIdForUpdate(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
        boolean owns = (user.getId() != null && user.getId().equals(order.getUserId()))
                || (user.getPhone() != null && user.getPhone().equals(order.getPhone()));
        if (!owns) {
            throw new IllegalArgumentException("Order not found: " + orderId);
        }

        LocalDateTime now = BusinessTime.now();
        if (!isCustomerCancellable(order)) {
            throw new IllegalArgumentException(
                    "This order can no longer be cancelled because the kitchen has started preparing it.");
        }

        OrderStatus previousStatus = order.getStatus();
        String actor = "CUSTOMER:" + user.getId();
        validateTransition(previousStatus, OrderStatus.CANCELLED, order, CUSTOMER_CANCEL_REASON);

        order.setStatus(OrderStatus.CANCELLED);
        order.setLastStatusChangedAt(now);
        order.setCancelledAt(now);
        order.setCancelledBy(actor);
        order.setCancelReason(CUSTOMER_CANCEL_REASON);
        restoreRetailInventory(order);
        refundService.initiateCancellationRefund(order, now);
        orderRepo.save(order);

        recordStatusHistory(order.getId(), previousStatus, OrderStatus.CANCELLED,
                null, actor, now, CUSTOMER_CANCEL_REASON, null, "STATUS_CHANGE");
        return order;
    }

    /** Customers may cancel until preparation starts: PRE_ORDERED or ORDER_PLACED only. */
    private boolean isCustomerCancellable(Order order) {
        return order.getStatus() == OrderStatus.ORDER_PLACED || order.getStatus() == OrderStatus.PRE_ORDERED;
    }

    private void restoreRetailInventory(Order order) {
        orderItemRepo.findAllByOrderId(order.getId()).forEach(item ->
                menuRepository.findById(item.getItemId()).ifPresent(menuItem -> {
                    if (menuItem.getProductType() == ProductType.RETAIL_PRODUCT) {
                        inventoryService.restoreInventory(item.getItemId(), (long) item.getQuantity(),
                                order.getOrderNumber());
                        if (mrpSaleLedger != null) mrpSaleLedger.reverse(item.getId());
                    }
                }));
    }

    @Transactional
    public void markOrderPaidByRazorpayOrderId(String razorpayOrderId, String razorpayPaymentId) {
        Order order = orderRepo.findByRazorpayOrderIdForUpdate(razorpayOrderId)
               .orElseThrow(() -> new IllegalArgumentException("Order not found for razorpayOrderId: " + razorpayOrderId));

       log.info("[PaymentGateway] Marking order PAID via Razorpay | orderId={} orderNumber={} razorpayOrderId={}",
               order.getId(), order.getOrderNumber(), razorpayOrderId);

       // REFUNDED too: a repeated success event must not turn a refunded order back into a paid one.
       if ("PAID".equalsIgnoreCase(order.getPaymentStatus()) || "REFUNDED".equalsIgnoreCase(order.getPaymentStatus())) {
           log.info("[PaymentGateway] Order already settled; duplicate Razorpay success event is idempotent | orderId={}",
                   order.getId());
           return;
       }

       order.setPaymentStatus("PAID");
       order.setPaymentMethod(PaymentMethod.RAZORPAY);
        if (razorpayPaymentId != null && !razorpayPaymentId.isBlank()) {
            order.setRazorpayPaymentId(razorpayPaymentId.trim());
        }
       if (order.getStatus() == OrderStatus.CANCELLED) {
           // Cancelled while the customer was still paying: the money goes straight back.
           refundService.initiateCancellationRefund(order, BusinessTime.now());
       }
       orderRepo.save(order);

       log.info("[PaymentGateway] Order payment confirmed | orderId={} orderNumber={} paymentStatus=PAID | Now eligible for Kitchen Queue",
               order.getId(), order.getOrderNumber());

       // whatsappService.sendOrderPlaced(order.getPhone(), order.getId());
    }

    /** PhonePe confirmed the full amount. Only called by PhonePePaymentService, after its own amount check. */
    @Transactional
    public void markOrderPaidByPhonePe(Long orderId) {
        Order order = orderRepo.findByIdForUpdate(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
        if ("PAID".equalsIgnoreCase(order.getPaymentStatus()) || "REFUNDED".equalsIgnoreCase(order.getPaymentStatus())) {
            return;
        }
        order.setPaymentStatus("PAID");
        order.setPaymentMethod(PaymentMethod.PHONEPE);
        if (order.getStatus() == OrderStatus.CANCELLED) {
            // Cancelled while the customer was still paying: the money goes straight back.
            refundService.initiateCancellationRefund(order, BusinessTime.now());
        }
        orderRepo.save(order);
        log.info("[PaymentGateway] Order payment confirmed via PhonePe | orderId={} orderNumber={} status={}",
                order.getId(), order.getOrderNumber(), order.getStatus());
    }

    /** Closes an order whose online payment ended without money, and puts reserved stock back. */
    @Transactional
    public void cancelUnpaidOrder(Long orderId, String reason) {
        Order order = orderRepo.findByIdForUpdate(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
        if (!"PENDING".equalsIgnoreCase(order.getPaymentStatus()) || !isCustomerCancellable(order)) {
            return;
        }
        LocalDateTime now = BusinessTime.now();
        OrderStatus previousStatus = order.getStatus();
        order.setStatus(OrderStatus.CANCELLED);
        order.setLastStatusChangedAt(now);
        order.setCancelledAt(now);
        order.setCancelledBy("SYSTEM");
        order.setCancelReason(reason);
        restoreRetailInventory(order);
        refundService.initiateCancellationRefund(order, now);
        orderRepo.save(order);
        recordStatusHistory(order.getId(), previousStatus, OrderStatus.CANCELLED,
                null, "SYSTEM", now, reason, null, "STATUS_CHANGE");
    }

    @Transactional
    public void markOrderPaidByWallet(Long orderId) {
       Order order = orderRepo.findById(orderId).orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));

       log.info("[PaymentGateway] Marking order PAID via Wallet | orderId={} orderNumber={}",
               order.getId(), order.getOrderNumber());

       order.setPaymentStatus("PAID");
       order.setPaymentMethod(PaymentMethod.WALLET);
       orderRepo.save(order);

       log.info("[PaymentGateway] Order payment confirmed | orderId={} orderNumber={} paymentStatus=PAID | Now eligible for Kitchen Queue",
               order.getId(), order.getOrderNumber());

       // whatsappService.sendOrderPlaced(order.getPhone(), order.getId());
    }

    /**
     * Builds a location filter Specification from a resolved scope.
     * @return {@code null} when the scope is empty (SUPER_ADMIN "All Locations", no
     *         filter); a Specification restricting to the scope's IDs otherwise
     *         (an empty ID list yields a predicate that matches nothing).
     */
    private Specification<Order> locationScopeSpec(Optional<List<Long>> scope) {
        if (scope == null || scope.isEmpty()) {
            return null;
        }
        List<Long> ids = scope.get();
        if (ids.isEmpty()) {
            return (root, cq, cb) -> cb.disjunction();
        }
        return (root, cq, cb) -> root.get("location").get("id").in(ids);
    }

    private Specification<Order> matchesQuery(String rawQuery) {        String normalized = rawQuery.trim().toLowerCase(Locale.ROOT);
        return (root, cq, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.like(cb.lower(root.get("phone")), "%" + normalized + "%"));
            if (normalized.chars().allMatch(Character::isDigit)) {
                predicates.add(cb.equal(root.get("id"), Long.parseLong(normalized)));
            }
            return cb.or(predicates.toArray(Predicate[]::new));
        };
    }

    private Pageable sanitizePageable(Pageable pageable) {
        if (pageable == null || pageable.isUnpaged()) {
            return PageRequest.of(0, 10, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
        }
        if (pageable.getSort().isSorted()) {
            return pageable;
        }
        return PageRequest.of(pageable.getPageNumber(), pageable.getPageSize(), Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
    }

    private List<AdminOrderResponse> buildAdminOrderResponses(List<Order> orders) {
        if (orders == null || orders.isEmpty()) {
            return List.of();
        }

        List<Long> orderIds = orders.stream().map(Order::getId).filter(Objects::nonNull).toList();
        List<OrderItem> orderItems = orderIds.isEmpty() ? List.of() : orderItemRepo.findAllByOrderIdIn(orderIds);
        Map<Long, List<OrderItem>> itemsByOrderId = orderItems.stream().collect(Collectors.groupingBy(OrderItem::getOrderId));

        Set<Long> menuIds = orderItems.stream()
                .map(OrderItem::getItemId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, MenuItem> menuById = menuIds.isEmpty() ? Map.of() : menuRepository.findAllById(menuIds).stream()
                .collect(Collectors.toMap(MenuItem::getId, item -> item));

        Map<Long, List<OrderStatusHistory>> historyByOrderId = orderIds.isEmpty()
                ? Map.of()
                : orderStatusHistoryRepository.findAllByOrderIdInOrderByChangedAtDesc(orderIds).stream()
                .collect(Collectors.groupingBy(OrderStatusHistory::getOrderId));

        // Batch-load users for customer name display
        Set<Long> userIds = orders.stream()
                .map(Order::getUserId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, User> userById = userIds.isEmpty() ? Map.of()
                : userRepository.findAllById(userIds).stream()
                        .collect(Collectors.toMap(User::getId, u -> u));

        // Newest refund first, so the first row per order is its latest attempt.
        Map<Long, List<OrderRefund>> refundsByOrderId = orderIds.isEmpty()
                ? Map.of()
                : orderRefundRepository.findAllByOrderIdInOrderByIdDesc(orderIds).stream()
                .collect(Collectors.groupingBy(OrderRefund::getOrderId));

        LocalDateTime now = BusinessTime.now();
        List<AdminOrderResponse> responses = new ArrayList<>();
        for (Order order : orders) {
            AdminOrderResponse response = toAdminOrderResponse(order, itemsByOrderId.getOrDefault(order.getId(), List.of()), menuById, historyByOrderId.getOrDefault(order.getId(), List.of()), now, userById);
            List<OrderRefund> refunds = refundsByOrderId.getOrDefault(order.getId(), List.of());
            response.setRefunds(refunds.stream().map(OrderService::toRefundAttempt).toList());
            if (!refunds.isEmpty() && REFUND_PROBLEM_STATUSES.contains(refunds.get(0).getStatus())) {
                response.setRefundFailureReason(refunds.get(0).getFailureReason());
            }
            responses.add(response);
        }
        return responses;
    }

    private static RefundAttemptResponse toRefundAttempt(OrderRefund refund) {
        RefundAttemptResponse attempt = new RefundAttemptResponse();
        attempt.setId(refund.getId());
        attempt.setMethod(refund.getMethod());
        attempt.setStatus(refund.getStatus());
        attempt.setAmount(refund.getAmount());
        attempt.setProviderRefundId(refund.getProviderRefundId());
        attempt.setFailureReason(refund.getFailureReason());
        attempt.setSpeedRequested(refund.getSpeedRequested());
        attempt.setSpeedProcessed(refund.getSpeedProcessed());
        attempt.setAcquirerArn(refund.getAcquirerArn());
        attempt.setPaymentId(refund.getPaymentId());
        attempt.setPaymentMethod(refund.getPaymentMethod());
        attempt.setPaymentVpa(refund.getPaymentVpa());
        attempt.setPaymentBank(refund.getPaymentBank());
        attempt.setPaymentCardLast4(refund.getPaymentCardLast4());
        attempt.setPaymentAmount(refund.getPaymentAmount());
        attempt.setAttempts(refund.getAttempts());
        attempt.setRequestedAt(refund.getCreatedAt());
        attempt.setUpdatedAt(refund.getUpdatedAt());
        attempt.setCompletedAt(refund.getCompletedAt());
        return attempt;
    }

    private AdminOrderResponse toAdminOrderResponse(Order order,
                                                    List<OrderItem> orderItems,
                                                    Map<Long, MenuItem> menuById,
                                                    List<OrderStatusHistory> historyEntries,
                                                    LocalDateTime now,
                                                    Map<Long, User> userById) {
        AdminOrderResponse response = new AdminOrderResponse();
        response.setId(order.getId());
        response.setOrderNumber(order.getOrderNumber());
        response.setLocationId(order.getLocation() == null ? null : order.getLocation().getId());
        response.setLocationName(order.getLocation() == null ? null : order.getLocation().getName());
        response.setPhone(order.getPhone());
        response.setUserId(order.getUserId());
        // Resolve customer display name from users table; fall back to phone
        User user = order.getUserId() != null ? userById.get(order.getUserId()) : null;
        response.setUserName(user != null && user.getName() != null ? user.getName() : null);
        response.setStatus(order.getStatus());
        response.setPaymentStatus(order.getPaymentStatus());
        response.setPaymentMethod(order.getPaymentMethod());
        response.setCreatedAt(order.getCreatedAt());
        response.setLastStatusChangedAt(order.getLastStatusChangedAt());
        response.setStartedAt(order.getStartedAt());
        response.setReadyAt(order.getReadyAt());
        response.setCompletedAt(order.getCompletedAt());
        response.setScheduledAt(order.getScheduledAt());
        response.setPreOrder(order.isPreOrder());
        response.setAdminNote(order.getAdminNote());
        response.setAssignedAdmin(order.getAssignedAdmin());
        response.setLive(isLive(order));
        TaxSummary taxSummary = taxSummary(order, orderItems, menuById);
        response.setBaseAmount(MoneyService.amount(orderItems.stream()
                .map(OrderItem::getGrossBaseAmount)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add)));
        response.setDiscountAmount(MoneyService.amount(order.getCouponDiscount()));
        response.setTaxableAmount(taxSummary.taxableAmount());
        response.setCgstAmount(taxSummary.cgstAmount());
        response.setSgstAmount(taxSummary.sgstAmount());
        response.setIgstAmount(taxSummary.igstAmount());
        response.setTotalTax(taxSummary.totalTax());
        response.setCustomerPaid(MoneyService.amount(order.getGrandTotal()));
        response.setInvoiceAvailable(order.getId() != null && order.getGrandTotal() != null);
        response.setCancelReason(order.getCancelReason());
        response.setCancelledAt(order.getCancelledAt());
        response.setCancelledBy(order.getCancelledBy());
        response.setRefundStatus(order.getRefundStatus());
        response.setRefundAmount(order.getRefundAmount());
        response.setRefundReference(order.getRefundReference());

        int totalItems = 0;
        double total = 0;
        List<AdminOrderResponse.ItemSummary> itemSummaries = new ArrayList<>();
        for (OrderItem orderItem : orderItems) {
            totalItems += orderItem.getQuantity();
            MenuItem menuItem = menuById.get(orderItem.getItemId());
            AdminOrderResponse.ItemSummary itemSummary = new AdminOrderResponse.ItemSummary();
            itemSummary.setLineId(orderItem.getId());
            itemSummary.setReady(orderItem.getReadyAt() != null);
            itemSummary.setItemId(orderItem.getItemId());
            itemSummary.setQuantity(orderItem.getQuantity());
            if (menuItem != null) {
                itemSummary.setName(menuItem.getName());
                double unitPrice = orderItem.getUnitCustomerPrice() != null
                        ? orderItem.getUnitCustomerPrice().doubleValue()
                        : orderItem.getSellingPriceSnapshot() != null
                        ? orderItem.getSellingPriceSnapshot().doubleValue()
                        : pricingService.getCurrentSellingPrice(menuItem.getId()).doubleValue();
                itemSummary.setPrice(unitPrice);
                itemSummary.setImageUrl(menuItem.getImageUrl());
                itemSummary.setIsVeg(menuItem.getIsVeg());
                itemSummary.setCategory(menuItem.getCategory() != null ? menuItem.getCategory().getName() : null);
                itemSummary.setCategoryImageUrl(menuItem.getCategory() != null ? menuItem.getCategory().getImageUrl() : null);
                double subtotal = orderItem.getTotalCustomerPrice() != null
                        ? orderItem.getTotalCustomerPrice().doubleValue()
                        : unitPrice * orderItem.getQuantity();
                itemSummary.setSubtotal(subtotal);
                total += subtotal;
            }
            itemSummaries.add(itemSummary);
        }
        response.setItems(itemSummaries);
        response.setTotalItems(totalItems);
        response.setTotal(total);

        LocalDateTime createdAt = order.getCreatedAt();
        LocalDateTime stageAnchor = order.getLastStatusChangedAt() != null ? order.getLastStatusChangedAt() : createdAt;
        response.setAgeMinutes(minutesBetween(createdAt, now));
        response.setStageAgeMinutes(minutesBetween(stageAnchor, now));
        response.setDelayed(isDelayed(order, now));
        response.setAvailableTransitions(allowedTransitionsFor(order.getStatus()));

        List<AdminOrderResponse.HistoryEntry> history = historyEntries.stream()
                .limit(8)
                .map(entry -> {
                    AdminOrderResponse.HistoryEntry historyEntry = new AdminOrderResponse.HistoryEntry();
                    historyEntry.setPreviousStatus(entry.getPreviousStatus());
                    historyEntry.setNewStatus(entry.getNewStatus());
                    historyEntry.setChangedBy(entry.getChangedBy());
                    historyEntry.setPerformedByUserId(entry.getPerformedByUserId());
                    historyEntry.setNote(entry.getNote());
                    historyEntry.setReason(entry.getReason());
                    historyEntry.setActionType(entry.getActionType());
                    historyEntry.setChangedAt(entry.getChangedAt());
                    return historyEntry;
                })
                .toList();
        response.setHistory(history);
        return response;
    }

    private TaxSummary taxSummary(Order order, List<OrderItem> items, Map<Long, MenuItem> menuById) {
        TaxSummary stored = new TaxSummary(
                sumTax(items, OrderItem::getTaxableAmount),
                sumTax(items, OrderItem::getCgstAmount),
                sumTax(items, OrderItem::getSgstAmount),
                sumTax(items, OrderItem::getIgstAmount),
                sumTax(items, OrderItem::getTotalTax));
        if (stored.totalTax().compareTo(BigDecimal.ZERO) > 0
                || taxCalculationService == null || items.isEmpty()) return stored;

        List<TaxCalculationService.TaxCalculationResult> calculated = new ArrayList<>();
        for (OrderItem item : items) {
            MenuItem menuItem = menuById.get(item.getItemId());
            if (menuItem == null || menuItem.getTaxProfile() == null
                    || !Boolean.TRUE.equals(menuItem.getTaxProfile().getActive())
                    || menuItem.getTaxProfile().getGstRate() == null
                    || menuItem.getTaxProfile().getGstRate().compareTo(BigDecimal.ZERO) <= 0) {
                return stored;
            }
            BigDecimal customerAmount = item.getTotalCustomerPrice();
            if (customerAmount == null || customerAmount.compareTo(BigDecimal.ZERO) <= 0) {
                customerAmount = item.getLineTotal();
            }
            if (customerAmount == null || customerAmount.compareTo(BigDecimal.ZERO) <= 0) return stored;
            BigDecimal divisor = BigDecimal.ONE.add(menuItem.getTaxProfile().getGstRate()
                    .divide(BigDecimal.valueOf(100), 8, MoneyService.ROUNDING));
            BigDecimal taxable = customerAmount.divide(divisor, MoneyService.SCALE, MoneyService.ROUNDING);
            calculated.add(taxCalculationService.calculate(taxable, menuItem.getTaxProfile()));
        }
        return new TaxSummary(
                sumTax(calculated, TaxCalculationService.TaxCalculationResult::taxableAmount),
                sumTax(calculated, TaxCalculationService.TaxCalculationResult::cgstAmount),
                sumTax(calculated, TaxCalculationService.TaxCalculationResult::sgstAmount),
                sumTax(calculated, TaxCalculationService.TaxCalculationResult::igstAmount),
                sumTax(calculated, TaxCalculationService.TaxCalculationResult::totalTax));
    }

    private static <T> BigDecimal sumTax(List<T> values, java.util.function.Function<T, BigDecimal> getter) {
        return MoneyService.amount(values.stream().map(getter).filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add));
    }

    private record TaxSummary(BigDecimal taxableAmount, BigDecimal cgstAmount,
                              BigDecimal sgstAmount, BigDecimal igstAmount, BigDecimal totalTax) {}

    // ── Pre-order methods ────────────────────────────────────────────────────

    /** Returns available meals explicitly enabled for advance ordering. */
    @Transactional(readOnly = true)
    public List<com.broandbro.qrapp.dto.MenuItemResponse> getPreOrderItems() {
        return getPreOrderItems(null);
    }

    @Transactional(readOnly = true)
    public List<com.broandbro.qrapp.dto.MenuItemResponse> getPreOrderItems(Long locationId) {
        List<MenuItem> items = menuRepository.findPreOrderEligible(locationId, List.of(com.broandbro.qrapp.enums.OrderingAvailability.BOTH, com.broandbro.qrapp.enums.OrderingAvailability.PREORDER_ONLY));
        java.util.Map<Long, List<PreOrderScheduleService.MealPeriod>> periodsByLocation = new java.util.HashMap<>();
        return items.stream().filter(item -> Boolean.TRUE.equals(item.getAvailable()) && !Boolean.TRUE.equals(item.getIsHidden()) && !Boolean.TRUE.equals(item.getIsDeleted()) && item.getProductType() != ProductType.RETAIL_PRODUCT).map(item -> {
            com.broandbro.qrapp.dto.MenuItemResponse r = new com.broandbro.qrapp.dto.MenuItemResponse();
            r.setId(item.getId());
            r.setLocationId(item.getLocation() == null ? null : item.getLocation().getId());
            r.setName(item.getName());
            r.setDescription(item.getDescription());
            r.setImageUrl(item.getImageUrl());
            r.setIsVeg(item.getIsVeg());
            r.setCategory(item.getCategory());
            r.setTag(item.getTag());
            r.setOrderingAvailability(item.getOrderingAvailability());
            Long periodLocation = item.getLocation() == null ? null : item.getLocation().getId();
            r.setPreorderMealPeriods(periodLocation == null ? List.of() : PreOrderScheduleService.activePeriodIds(item,
                    periodsByLocation.computeIfAbsent(periodLocation, preOrderScheduleService::periods)));
            r.setProductType(item.getProductType());
            r.setAvailable(item.getAvailable());
            r.setIsHidden(item.getIsHidden());
            try {
                r.setPrice(pricingService.getCurrentSellingPrice(item.getId()));
            } catch (Exception e) {
                r.setPrice(java.math.BigDecimal.ZERO);
            }
            return r;
        }).filter(r -> !r.getPreorderMealPeriods().isEmpty()).toList();
    }

    /** Returns IDs explicitly restricted to scheduled orders. */
    private java.util.Set<Long> resolvePreOrderOnlyItemIds(List<Long> itemIds) {
        if (itemIds == null || itemIds.isEmpty()) return java.util.Set.of();
        return menuRepository.findAllById(itemIds).stream()
                .filter(m -> m.getOrderingAvailability() != null && !m.getOrderingAvailability().allowsRegularOrder())
                .map(com.broandbro.qrapp.entity.MenuItem::getId)
                .collect(java.util.stream.Collectors.toSet());
    }

    /**
     * Creates a pre-order scheduled for a future date/time.
     * Same flow as createOrder, but with PRE_ORDERED status and scheduledAt set.
     */
    @Transactional
    public CreateOrderResult createPreOrder(CreatePreOrderRequest req, User user) {
        log.info("[createPreOrder] Starting — scheduledAt={} itemCount={}", req.getScheduledAt(), req.getItems().size());
        preOrderScheduleService.reserve(req.getLocationId(), req.getScheduledAt(), null);

        LocalDateTime now = BusinessTime.now();
        Order order = new Order();
        order.setPhone(user != null ? user.getPhone() : req.getPhone());
        order.setUserId(user != null ? user.getId() : null);
        order.setStatus(OrderStatus.PRE_ORDERED);
        order.setPaymentStatus("PENDING");
        order.setPaymentMethod(req.getPaymentMethod() != null ? req.getPaymentMethod() : PaymentMethod.RAZORPAY);
        order.setCreatedAt(now);
        order.setLastStatusChangedAt(now);
        order.setPriority(OrderPriority.NORMAL);
        order.setPreOrder(true);
        order.setScheduledAt(req.getScheduledAt());
        if (req.getLocationId() != null) {
            Location requestedLocation = locationRepository.findById(req.getLocationId())
                    .orElseThrow(() -> new IllegalArgumentException("Location not found: " + req.getLocationId()));
            if (user != null) locationAccessService.requireLocationAccess(user, req.getLocationId());
            order.setLocation(requestedLocation);
        }
        if (req.getCustomerNote() != null && !req.getCustomerNote().isBlank()) {
            order.setAdminNote(req.getCustomerNote());
        }

        // ── Build item list and resolve location before order number generation ────
        List<Object[]> itemSnaps = new java.util.ArrayList<>();
        java.math.BigDecimal subtotal = java.math.BigDecimal.ZERO;
        List<MenuItem> preOrderMenuItems = new java.util.ArrayList<>();

        List<CreateOrderRequest.Item> orderItems = req.getItems().stream().map(i -> {
            CreateOrderRequest.Item item = new CreateOrderRequest.Item();
            item.setItemId(i.getItemId());
            item.setQuantity(i.getQuantity());
            return item;
        }).toList();

        for (CreateOrderRequest.Item i : orderItems) {
            log.info("[createPreOrder] Looking up menuItem id={}", i.getItemId());
            MenuItem menuItem = menuRepository.findById(i.getItemId())
                    .orElseThrow(() -> new RuntimeException("MenuItem not found: " + i.getItemId()));
            if (menuItem.getOrderingAvailability() == null || !menuItem.getOrderingAvailability().allowsPreOrder()) {
                throw new OrderValidationException("PREORDER_NOT_ELIGIBLE", "Item is not enabled for pre-orders: " + menuItem.getName());
            }
            if (!Boolean.TRUE.equals(menuItem.getAvailable()) || Boolean.TRUE.equals(menuItem.getIsHidden())
                    || Boolean.TRUE.equals(menuItem.getIsDeleted()) || menuItem.getProductType() == ProductType.RETAIL_PRODUCT) {
                throw new OrderValidationException("ITEM_UNAVAILABLE", "Item is not available for advance preparation: " + menuItem.getName());
            }
            // Scope the pre-order to the location of its items (menu is location-owned).
            if (order.getLocation() == null && menuItem.getLocation() != null) {
                order.setLocation(menuItem.getLocation());
            }
            if (order.getLocation() == null || menuItem.getLocation() == null
                    || !java.util.Objects.equals(order.getLocation().getId(), menuItem.getLocation().getId())) {
                throw new OrderValidationException("LOCATION_MISMATCH", "Pre-order items must belong to the selected location");
            }
            Long vendorId = menuItem.getVendor() != null ? menuItem.getVendor().getId() : null;
            log.info("[createPreOrder] MenuItem found — id={} name='{}' vendorId={}", menuItem.getId(), menuItem.getName(), vendorId);

            PricingService.OrderItemSnapshot snap = pricingService.createSnapshot(i.getItemId(), vendorId, i.getQuantity());
            log.info("[createPreOrder] Snapshot — itemId={} qty={} sellingPrice={} lineTotal={}",
                    i.getItemId(), i.getQuantity(), snap.sellingPriceSnapshot(), snap.lineTotal());

            if (snap.sellingPriceSnapshot() == null || snap.sellingPriceSnapshot().compareTo(java.math.BigDecimal.ZERO) <= 0) {
                throw new OrderValidationException("INVALID_PRICE", "Pre-order item must have a positive selling price.");
            }

            preOrderMenuItems.add(menuItem);
            itemSnaps.add(new Object[]{i, snap});
            subtotal = subtotal.add(snap.lineTotal());
        }
        preOrderScheduleService.requireServedAt(req.getLocationId() != null ? req.getLocationId() : order.getLocation().getId(),
                req.getScheduledAt(), preOrderMenuItems);

        // ── Validate location and extract location code ────────────────────────────
        if (order.getLocation() == null) {
            throw new OrderValidationException("LOCATION_REQUIRED", "Pre-order must have a location");
        }
        
        String locationCode = order.getLocation().getCode();
        if (locationCode == null || locationCode.isBlank()) {
            throw new OrderValidationException(
                "LOCATION_CODE_MISSING",
                "Location '" + order.getLocation().getName() + "' has no location code. " +
                "Location code is required to generate the order number."
            );
        }

        // ── Generate location-specific order number with pessimistic locking
        String orderNumber = orderNumberGenerator.generateOrderNumber(locationCode, now.toLocalDate());
        order.setOrderNumber(orderNumber);
        order.setLocationCode(locationCode); // Store immutable location code snapshot
        log.info("[createPreOrder] Order number generated: {}", orderNumber);

        log.info("[createPreOrder] Subtotal after items: {}", subtotal);

        java.math.BigDecimal couponDiscount = java.math.BigDecimal.ZERO;

        // Codes only: the pre-order screens don't show an offer that needs no code.
        AppliedOffer offer = hasCode(req.getPromotionCode())
                ? codeOffer(req.getPromotionCode(), orderItems, user, subtotal, order.getLocation().getId()) : null;
        if (offer != null) {
            couponDiscount = offer.discount();
            order.setCouponCode(offer.reference());
            order.setCouponDiscount(couponDiscount);
            log.info("[createPreOrder] Coupon applied — code={} discount={}", offer.reference(), couponDiscount);
        }

        List<TaxCalculationService.TaxCalculationResult> adjustedTaxes =
                calculateDiscountedTaxes(itemSnaps, couponDiscount);
        for (int index = 0; index < itemSnaps.size(); index++) {
            Object[] pair = itemSnaps.get(index);
            itemSnaps.set(index, new Object[]{pair[0], pair[1], adjustedTaxes.get(index)});
        }
        BigDecimal baseSubtotal = itemSnaps.stream()
                .map(pair -> ((PricingService.OrderItemSnapshot) pair[1]).lineTotal())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        order.setSubtotal(baseSubtotal);
        java.math.BigDecimal tax = itemSnaps.stream()
                .map(pair -> ((TaxCalculationService.TaxCalculationResult) pair[2]).totalTax())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        order.setTax(tax);
        BigDecimal inclusiveGrandTotal = adjustedTaxes.stream()
                .map(TaxCalculationService.TaxCalculationResult::totalAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        order.setGrandTotal(MoneyService.amount(inclusiveGrandTotal));
        CartCheckService.requireAgreedTotal(req.getExpectedTotal(), order.getGrandTotal());
        log.info("[createPreOrder] Totals — subtotal={} couponDiscount={} grandTotal={}",
                subtotal, couponDiscount, order.getGrandTotal());

        log.info("[createPreOrder] Saving order ...");
        order = orderRepo.save(order);
        log.info("[createPreOrder] Order saved — id={}", order.getId());
        if (offer != null) recordPromotionUsage(offer, user, order, subtotal);

        recordStatusHistory(order.getId(), null, OrderStatus.PRE_ORDERED, "Pre-order created for " + req.getScheduledAt(), "SYSTEM", now);

        for (Object[] pair : itemSnaps) {
            CreateOrderRequest.Item i = (CreateOrderRequest.Item) pair[0];
            PricingService.OrderItemSnapshot snap = (PricingService.OrderItemSnapshot) pair[1];
            TaxCalculationService.TaxCalculationResult adjustedTax =
                    (TaxCalculationService.TaxCalculationResult) pair[2];
            OrderItem oi = new OrderItem();
            oi.setOrderId(order.getId());
            oi.setItemId(i.getItemId());
            oi.setQuantity(i.getQuantity());
            oi.setSellingPriceSnapshot(snap.sellingPriceSnapshot());
            oi.setCostPriceSnapshot(snap.costPriceSnapshot());
            oi.setProfitSnapshot(snap.profitSnapshot());
            oi.setLineTotal(adjustedTax.totalAmount());
            applyTaxSnapshot(oi, snap, adjustedTax,
                    snap.lineTotal().subtract(adjustedTax.taxableAmount()));
            orderItemRepo.save(oi);
            log.info("[createPreOrder] OrderItem saved — orderId={} itemId={} qty={} lineTotal={}",
                    order.getId(), i.getItemId(), i.getQuantity(), snap.lineTotal());
        }
        invoiceService.createIfAbsent(order);

        log.info("[createPreOrder] Completed — orderId={} orderNumber={}", order.getId(), order.getOrderNumber());
        return new CreateOrderResult(order, java.util.List.of());
    }

    /**
     * Returns all pre-orders with optional date-range filtering.
     */
    @Transactional(readOnly = true)
    public Page<AdminOrderResponse> getAdminPreOrders(
            Optional<String> status,
            Optional<String> query,
            Optional<LocalDateTime> scheduledFrom,
            Optional<LocalDateTime> scheduledTo,
            Optional<List<Long>> locationScope,
            Pageable pageable) {

        Specification<Order> spec = (root, cq, cb) -> cb.isTrue(root.get("preOrder"));

        Specification<Order> locationSpec = locationScopeSpec(locationScope);
        if (locationSpec != null) {
            spec = spec.and(locationSpec);
        }

        if (status.isPresent() && !status.get().isBlank()) {
            OrderStatus parsedStatus = parseStatus(status.get());
            spec = spec.and((root, cq, cb) -> cb.equal(root.get("status"), parsedStatus));
        }

        if (scheduledFrom.isPresent()) {
            LocalDateTime from = scheduledFrom.get();
            spec = spec.and((root, cq, cb) -> cb.greaterThanOrEqualTo(root.get("scheduledAt"), from));
        }

        if (scheduledTo.isPresent()) {
            LocalDateTime to = scheduledTo.get();
            spec = spec.and((root, cq, cb) -> cb.lessThanOrEqualTo(root.get("scheduledAt"), to));
        }

        if (query.isPresent() && !query.get().isBlank()) {
            spec = spec.and(matchesQuery(query.get()));
        }

        Pageable effectivePageable = PageRequest.of(
                pageable.getPageNumber(),
                pageable.getPageSize(),
                Sort.by(Sort.Order.asc("scheduledAt"), Sort.Order.desc("createdAt")));
        Page<Order> page = orderRepo.findAll(spec, effectivePageable);
        List<AdminOrderResponse> content = buildAdminOrderResponses(page.getContent());
        return new PageImpl<>(content, effectivePageable, page.getTotalElements());
    }

    /**
     * Returns dashboard stats for the pre-order management panel.
     */
    @Transactional(readOnly = true)
    public AdminPreOrderDashboardResponse getAdminPreOrderDashboard(int upcomingLimit, Optional<List<Long>> locationScope) {
        if (locationScope.isPresent() && locationScope.get().isEmpty()) {
            AdminPreOrderDashboardResponse empty = new AdminPreOrderDashboardResponse();
            empty.setUpcomingQueue(List.of());
            return empty;
        }
        Specification<Order> preOrderSpec = (root, cq, cb) -> cb.isTrue(root.get("preOrder"));
        Specification<Order> locationSpec = locationScopeSpec(locationScope);
        if (locationSpec != null) {
            preOrderSpec = preOrderSpec.and(locationSpec);
        }
        List<Order> allPreOrders = orderRepo.findAll(preOrderSpec, Sort.by(Sort.Order.asc("scheduledAt")));

        LocalDateTime now = BusinessTime.now();
        LocalDate today = BusinessTime.today();
        LocalDate tomorrow = today.plusDays(1);

        AdminPreOrderDashboardResponse response = new AdminPreOrderDashboardResponse();
        response.setTotalPreOrders(allPreOrders.stream()
                .filter(o -> o.getStatus() != OrderStatus.CANCELLED).count());
        response.setTodayPreOrders(allPreOrders.stream()
                .filter(o -> o.getScheduledAt() != null && today.equals(o.getScheduledAt().toLocalDate()))
                .filter(o -> o.getStatus() != OrderStatus.CANCELLED).count());
        response.setTomorrowPreOrders(allPreOrders.stream()
                .filter(o -> o.getScheduledAt() != null && tomorrow.equals(o.getScheduledAt().toLocalDate()))
                .filter(o -> o.getStatus() != OrderStatus.CANCELLED).count());
        response.setPendingPreOrders(allPreOrders.stream()
                .filter(o -> o.getStatus() == OrderStatus.PRE_ORDERED).count());
        response.setAcceptedPreOrders(allPreOrders.stream()
                .filter(o -> o.getStatus() != OrderStatus.PRE_ORDERED && o.getStatus() != OrderStatus.CANCELLED).count());
        response.setCancelledPreOrders(allPreOrders.stream()
                .filter(o -> o.getStatus() == OrderStatus.CANCELLED).count());
        response.setOverduePreOrders(allPreOrders.stream()
                .filter(o -> o.getStatus() == OrderStatus.PRE_ORDERED)
                .filter(o -> o.getScheduledAt() != null && o.getScheduledAt().isBefore(now))
                .count());

        List<Order> upcoming = allPreOrders.stream()
                .filter(o -> o.getStatus() == OrderStatus.PRE_ORDERED)
                .filter(o -> o.getScheduledAt() != null)
                .sorted(Comparator.comparing(Order::getScheduledAt))
                .limit(upcomingLimit)
                .toList();
        response.setUpcomingQueue(buildAdminOrderResponses(upcoming));
        return response;
    }

    /**
     * Accepts a pre-order — transitions PRE_ORDERED → ORDER_PLACED.
     */
    @Transactional
    public AdminOrderResponse acceptPreOrder(Long orderId, String adminNote, String actor) {
        Order order = orderRepo.findByIdForUpdate(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Pre-order not found: " + orderId));
        if (!order.isPreOrder() || order.getStatus() != OrderStatus.PRE_ORDERED) {
            throw new IllegalStateException("Order " + orderId + " is not in PRE_ORDERED status");
        }
        if (!"PAID".equalsIgnoreCase(order.getPaymentStatus()) && order.getPaymentMethod() != PaymentMethod.PAY_AT_STALL)
            throw new OrderValidationException("PAYMENT_NOT_CONFIRMED", "Online payment must be confirmed before acceptance.");
        LocalDateTime now = BusinessTime.now();
        order.setStatus(OrderStatus.ORDER_PLACED);
        order.setLastStatusChangedAt(now);
        if (adminNote != null && !adminNote.isBlank()) {
            order.setAdminNote(adminNote);
        }
        if (actor != null) order.setAssignedAdmin(actor);
        orderRepo.save(order);
        recordStatusHistory(order.getId(), OrderStatus.PRE_ORDERED, OrderStatus.ORDER_PLACED,
                adminNote, actor, now);
        return getAdminOrder(orderId);
    }

    @Transactional
    public AdminOrderResponse reschedulePreOrder(Long id, LocalDateTime pickup, User customer,
                                                    Optional<List<Long>> scope, String actor) {
        Order order = orderRepo.findByIdForUpdate(id).orElseThrow(() -> new IllegalArgumentException("Pre-order not found"));
        assertOrderWithinScope(order, scope);
        if (customer != null && !(order.getUserId() != null ? order.getUserId().equals(customer.getId())
                : customer.getPhone() != null && customer.getPhone().equals(order.getPhone()))) {
            throw new AccessDeniedException("order_access_denied");
        }
        if (!order.isPreOrder() || !isCustomerCancellable(order))
            throw new OrderValidationException("PREORDER_NOT_EDITABLE", "Only orders awaiting preparation may be rescheduled.");
        preOrderScheduleService.reserve(order.getLocation().getId(), pickup, id);
        List<Long> orderedItemIds = orderItemRepo.findAllByOrderId(id).stream().map(OrderItem::getItemId).distinct().toList();
        preOrderScheduleService.requireServedAt(order.getLocation().getId(), pickup, menuRepository.findAllById(orderedItemIds));
        LocalDateTime oldPickup = order.getScheduledAt();
        OrderStatus oldStatus = order.getStatus();
        order.setScheduledAt(pickup);
        order.setStatus(OrderStatus.PRE_ORDERED);
        order.setLastStatusChangedAt(BusinessTime.now());
        orderRepo.save(order);
        recordStatusHistory(id, oldStatus, OrderStatus.PRE_ORDERED, "Pickup rescheduled from " + oldPickup + " to " + pickup, actor, BusinessTime.now());
        return buildAdminOrderResponses(List.of(order)).get(0);
    }

    @Transactional(readOnly = true)
    public List<AdminOrderResponse> getKitchenPreOrders(LocalDate date, Optional<List<Long>> scope) {
        Specification<Order> spec = (root, cq, cb) -> cb.and(cb.isTrue(root.get("preOrder")),
                cb.greaterThanOrEqualTo(root.get("scheduledAt"), date.atStartOfDay()),
                cb.lessThan(root.get("scheduledAt"), date.plusDays(1).atStartOfDay()),
                root.get("status").in(List.of(OrderStatus.ORDER_PLACED, OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.COMPLETED)));
        Specification<Order> locationSpec = locationScopeSpec(scope);
        if (locationSpec != null) spec = spec.and(locationSpec);
        return buildAdminOrderResponses(orderRepo.findAll(spec, Sort.by("scheduledAt")).stream()
                .filter(o -> "PAID".equalsIgnoreCase(o.getPaymentStatus()) || o.getPaymentMethod() == PaymentMethod.PAY_AT_STALL)
                .toList());
    }

    private void validateTransition(OrderStatus currentStatus, OrderStatus nextStatus, Order order, String reason) {
        List<OrderStatus> allowed = allowedTransitionsFor(currentStatus);
        if (!allowed.contains(nextStatus)) {
            throw new IllegalArgumentException("Cannot move order from " + currentStatus + " to " + nextStatus);
        }
        
        if (order != null && order.isPreOrder() && nextStatus != OrderStatus.CANCELLED) {
            boolean valid = (currentStatus == OrderStatus.PRE_ORDERED && nextStatus == OrderStatus.ORDER_PLACED)
                || (currentStatus == OrderStatus.ORDER_PLACED && nextStatus == OrderStatus.PREPARING)
                || (currentStatus == OrderStatus.PREPARING && nextStatus == OrderStatus.READY)
                || (currentStatus == OrderStatus.READY && nextStatus == OrderStatus.COMPLETED);
            if (!valid) throw new OrderValidationException("INVALID_PREORDER_STATUS", "Complete each pre-order preparation step in sequence.");
            if (!"PAID".equalsIgnoreCase(order.getPaymentStatus()) && order.getPaymentMethod() != PaymentMethod.PAY_AT_STALL)
                throw new OrderValidationException("PAYMENT_NOT_CONFIRMED", "Confirm payment before preparation.");
            if (nextStatus == OrderStatus.PREPARING && order.getScheduledAt() != null
                    && order.getScheduledAt().toLocalDate().isAfter(BusinessTime.today()))
                throw new OrderValidationException("PREORDER_TOO_EARLY", "Preparation starts on the scheduled pickup date.");
        }

        // Corrective transitions require a reason (audit trail)
        if (isCorrectiveTransition(currentStatus, nextStatus)) {
            if (reason == null || reason.trim().isEmpty()) {
                throw new IllegalArgumentException("Reason is required for corrective transition from " + currentStatus + " to " + nextStatus);
            }
        }
        
        // CRITICAL: Payment eligibility check for kitchen workflow
        // ORDER_PLACED → PREPARING requires payment to be eligible (PAID or PAY_AT_STALL/WALLET pending)
        if (currentStatus == OrderStatus.ORDER_PLACED && nextStatus == OrderStatus.PREPARING) {
            String paymentStatus = order != null ? order.getPaymentStatus() : null;
            PaymentMethod paymentMethod = order != null ? order.getPaymentMethod() : null;
            
            boolean isKitchenEligible = isOrderKitchenEligible(paymentStatus, paymentMethod);
            if (!isKitchenEligible) {
                throw new OrderValidationException(
                    "PAYMENT_NOT_CONFIRMED",
                    "Order cannot enter kitchen until payment is confirmed. " +
                    "Current payment status: " + paymentStatus + ", payment method: " + paymentMethod
                );
            }
        }
        
        // Payment gate: READY → COMPLETED (hand over) requires PAID status
        // This does NOT apply to COMPLETED → READY correction
        if (currentStatus == OrderStatus.READY && nextStatus == OrderStatus.COMPLETED) {
            String paymentStatus = order != null ? order.getPaymentStatus() : null;
            if (paymentStatus == null || !paymentStatus.equalsIgnoreCase("PAID")) {
                throw new OrderValidationException(
                    "PAYMENT_REQUIRED_FOR_HANDOVER",
                    "Order cannot be handed over until payment is completed. Current payment status: " + paymentStatus
                );
            }
        }
    }
    
    /**
     * Determines if an order is eligible to enter the kitchen queue.
     * 
     * Kitchen-eligible means:
     * - Payment is PAID (for online payment via RAZORPAY), OR
     * - Payment is PENDING and payment method is PAY_AT_STALL or WALLET
     *   (these methods don't require pre-confirmation)
     */
    private boolean isOrderKitchenEligible(String paymentStatus, PaymentMethod paymentMethod) {
        if (paymentStatus == null) {
            return false;
        }
        
        // PAID orders are always kitchen-eligible
        if (paymentStatus.equalsIgnoreCase("PAID")) {
            return true;
        }
        
        // PENDING payment only eligible for PAY_AT_STALL and WALLET (not RAZORPAY)
        if (paymentStatus.equalsIgnoreCase("PENDING")) {
            return paymentMethod == PaymentMethod.PAY_AT_STALL || paymentMethod == PaymentMethod.WALLET;
        }
        
        // FAILED or any other status = not kitchen eligible
        return false;
    }
    
    /**
     * Determines if a transition is corrective (backward in the normal workflow).
     * Corrective transitions require a reason for audit trail.
     */
    private boolean isCorrectiveTransition(OrderStatus from, OrderStatus to) {
        // Cancellation always needs a reason for the audit trail
        if (to == OrderStatus.CANCELLED) {
            return true;
        }
        // COMPLETED → READY is a corrective transition
        if (from == OrderStatus.COMPLETED && to == OrderStatus.READY) {
            return true;
        }
        // READY → PREPARING is a corrective transition
        if (from == OrderStatus.READY && to == OrderStatus.PREPARING) {
            return true;
        }
        return false;
    }

    private List<OrderStatus> allowedTransitionsFor(OrderStatus status) {
        if (status == null) {
            return List.of();
        }
        return switch (status) {
            // Pre-ordered can move to placed or cancelled
            case PRE_ORDERED -> List.of(OrderStatus.ORDER_PLACED, OrderStatus.CANCELLED);
            // Placed: forward to preparing/ready/completed, backward none, cancel anytime
            case ORDER_PLACED -> List.of(OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.COMPLETED, OrderStatus.CANCELLED);
            // Acknowledged: no transitions (not currently used in kitchen flow)
            case ACKNOWLEDGED -> List.of();
            // Preparing: forward to ready/completed, backward to placed, cancel anytime
            case PREPARING -> List.of(OrderStatus.ORDER_PLACED, OrderStatus.READY, OrderStatus.COMPLETED, OrderStatus.CANCELLED);
            // Ready: forward to completed, backward to preparing, cancel anytime
            case READY -> List.of(OrderStatus.PREPARING, OrderStatus.COMPLETED, OrderStatus.CANCELLED);
            // Delivered: no transitions (party orders only)
            case DELIVERED -> List.of();
            // Cancelled: terminal state, no transitions
            case CANCELLED -> List.of();
            // Completed: corrective transition back to READY (requires reason and authorization); cannot be cancelled
            case COMPLETED -> List.of(OrderStatus.READY);
        };
    }

    private boolean isLive(Order order) {
        return order != null && order.getStatus() != null && LIVE_STATUSES.contains(order.getStatus());
    }

    private boolean isDelayed(Order order, LocalDateTime now) {
        if (!isLive(order)) {
            return false;
        }
        long stageAge = minutesBetween(order.getLastStatusChangedAt() != null ? order.getLastStatusChangedAt() : order.getCreatedAt(), now);
        return switch (order.getStatus()) {
            case ORDER_PLACED -> stageAge >= 5;
            case PREPARING -> stageAge >= 15;
            // Ready food waits for the customer, not for the kitchen, so it is never late.
            default -> false;
        };
    }

    private long countByStatus(Collection<Order> orders, OrderStatus status) {
        return orders.stream().filter(order -> status == order.getStatus()).count();
    }

    private long minutesBetween(LocalDateTime start, LocalDateTime end) {
        if (start == null || end == null) {
            return 0L;
        }
        return Math.max(0L, Duration.between(start, end).toMinutes());
    }

    private OrderStatus parseStatus(String rawStatus) {
        try {
            return OrderStatus.valueOf(rawStatus.trim().toUpperCase(Locale.ROOT));
        } catch (Exception ex) {
            throw new IllegalArgumentException("Unsupported order status: " + rawStatus);
        }
    }


    private void recordStatusHistory(Long orderId,
                                     OrderStatus previousStatus,
                                     OrderStatus newStatus,
                                     String note,
                                     String changedBy,
                                     LocalDateTime changedAt,
                                     String reason,
                                     Long performedByUserId,
                                     String actionType) {
        OrderStatusHistory history = new OrderStatusHistory();
        history.setOrderId(orderId);
        history.setPreviousStatus(previousStatus);
        history.setNewStatus(newStatus);
        history.setNote(note);
        history.setChangedBy(changedBy);
        history.setPerformedByUserId(performedByUserId);
        history.setReason(reason);
        history.setActionType(actionType != null ? actionType : "STATUS_CHANGE");
        LocalDateTime now = BusinessTime.now();
        history.setChangedAt(changedAt != null ? changedAt : now);
        history.setCreatedAt(changedAt != null ? changedAt : now);
        orderStatusHistoryRepository.save(history);
    }

    // Overload for backward compatibility with existing callers
    private void recordStatusHistory(Long orderId,
                                     OrderStatus previousStatus,
                                     OrderStatus newStatus,
                                     String note,
                                     String changedBy,
                                     LocalDateTime changedAt) {
        recordStatusHistory(orderId, previousStatus, newStatus, note, changedBy, changedAt, null, null, "STATUS_CHANGE");
    }

    /**
     * Records a payment status change event in the payment_events table.
     * This creates an immutable audit trail for all manual payment updates.
     */
    private void recordPaymentEvent(Long orderId, 
                                   String previousStatus, 
                                   String newStatus,
                                   java.math.BigDecimal amount,
                                   PaymentMethod paymentMethod,
                                   String performedBy,
                                   LocalDateTime createdAt) {
        PaymentEvent event = new PaymentEvent();
        event.setOrderId(orderId);
        event.setPreviousStatus(previousStatus);
        event.setNewStatus(newStatus);
        event.setAmount(amount);
        event.setPaymentMethod(paymentMethod);
        event.setPerformedBy(performedBy);
        event.setCreatedAt(createdAt != null ? createdAt : BusinessTime.now());
        paymentEventRepository.save(event);
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    /** A promotion that applies to an order, and what it takes off. */
    private record AppliedOffer(Promotion promotion, BigDecimal discount) {
        /** Stored on the order. An offer without a code is known by its id. */
        String reference() { return promotion.getCode() != null ? promotion.getCode() : "AUTO_" + promotion.getId(); }
    }

    private static boolean hasCode(String code) { return code != null && !code.isBlank(); }

    /** Null when the code doesn't exist or doesn't apply. An order must not fail because of a code, so this never throws. */
    private AppliedOffer codeOffer(String code, List<CreateOrderRequest.Item> items, User user, BigDecimal subtotal, Long locationId) {
        if (user == null) return null;
        try {
            Promotion promotion = promotionRepository.findByCode(code.trim().toUpperCase()).orElse(null);
            if (promotion == null) {
                log.warn("Promotion not found at order creation: {}", code);
                return null;
            }
            return evaluateOffer(promotion, offerContext(items, user, subtotal, locationId));
        } catch (Exception e) {
            log.error("Error resolving promotion discount for code: {}", code, e);
            return null;
        }
    }

    /** The no-code offer that saves this customer the most, or null. */
    private AppliedOffer automaticOffer(List<CreateOrderRequest.Item> items, User user, BigDecimal subtotal, Long locationId) {
        if (user == null) return null;
        try {
            List<Promotion> automatic = promotionRepository.findActiveAutomatic(BusinessTime.now());
            if (automatic.isEmpty()) return null;
            EligibilityContext ctx = offerContext(items, user, subtotal, locationId);
            return automatic.stream().map(p -> evaluateOffer(p, ctx)).filter(java.util.Objects::nonNull)
                    .max(java.util.Comparator.comparing(AppliedOffer::discount)).orElse(null);
        } catch (Exception e) {
            log.error("Error resolving automatic offers", e);
            return null;
        }
    }

    private AppliedOffer evaluateOffer(Promotion promotion, EligibilityContext ctx) {
        EligibilityResult result = promotionRuleEngine.evaluate(ctx, promotion);
        if (!result.eligible()) {
            log.info("Promotion {} not applied at order creation: {}", promotion.getId(), result.failureReason());
            return null;
        }
        return result.discount() != null && result.discount().signum() > 0 ? new AppliedOffer(promotion, result.discount()) : null;
    }

    private EligibilityContext offerContext(List<CreateOrderRequest.Item> requested, User user, BigDecimal subtotal, Long locationId) {
        UserContext customer = new UserContext(user.getId(), (int) orderRepo.countPlacedByUserId(user.getId()),
                orderRepo.findLastPlacedAtByUserId(user.getId()).orElse(null), orderRepo.sumLifetimeSpendByUserId(user.getId()));
        List<CartItemContext> items = requested.stream().map(i -> {
            MenuItem item = menuRepository.findById(i.getItemId()).orElse(null);
            Long category = item != null && item.getCategory() != null ? item.getCategory().getId() : null;
            BigDecimal price = item != null ? pricingService.getCurrentSellingPrice(item.getId()) : BigDecimal.ZERO;
            return new CartItemContext(i.getItemId(), category, i.getQuantity(), price);
        }).toList();
        return new EligibilityContext(customer, new CartContext(locationId, subtotal, BigDecimal.ZERO, items), BusinessTime.now());
    }

    private void recordPromotionUsage(AppliedOffer offer, User user, Order order, BigDecimal subtotal) {
        try {
            promotionUsageRepository.save(PromotionUsage.builder()
                    .promotionId(offer.promotion().getId())
                    .userId(user.getId())
                    .orderId(order.getId())
                    .promotionCode(offer.promotion().getCode())
                    .discountAmount(offer.discount())
                    .orderSubtotal(subtotal)
                    .redeemedAt(BusinessTime.now())
                    .build());
        } catch (Exception e) {
            log.error("Failed to record use of promotion {} on order {}", offer.promotion().getId(), order.getId(), e);
        }
    }
}
