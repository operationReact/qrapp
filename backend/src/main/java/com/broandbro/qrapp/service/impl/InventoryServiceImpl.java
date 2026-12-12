package com.broandbro.qrapp.service.impl;

import com.broandbro.qrapp.dto.*;
import com.broandbro.qrapp.entity.Inventory;
import com.broandbro.qrapp.entity.InventoryAudit;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.enums.*;
import com.broandbro.qrapp.exception.*;
import com.broandbro.qrapp.repository.InventoryAuditRepository;
import com.broandbro.qrapp.repository.InventoryRepository;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.repository.LocationProductRepository;
import com.broandbro.qrapp.repository.ProductInventoryRepository;
import com.broandbro.qrapp.repository.ProductInventoryMovementRepository;
import com.broandbro.qrapp.entity.LocationProduct;
import com.broandbro.qrapp.entity.ProductInventory;
import com.broandbro.qrapp.entity.ProductInventoryMovement;
import com.broandbro.qrapp.service.InventoryService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.cache.annotation.CacheEvict;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Implementation of InventoryService.
 *
 * Provides production-grade inventory management with:
 * - Real-time stock validation
 * - Atomic inventory deduction with pessimistic locking
 * - Comprehensive audit trail
 * - Low stock tracking
 * - Out-of-stock handling
 * - Concurrency-safe ordering
 */
@Service
@RequiredArgsConstructor
@Slf4j
@Transactional
public class InventoryServiceImpl implements InventoryService {

    private final InventoryRepository inventoryRepository;
    private final InventoryAuditRepository inventoryAuditRepository;
    private final MenuRepository menuRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private LocationProductRepository locationProductRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ProductInventoryRepository productInventoryRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ProductInventoryMovementRepository productMovementRepository;

    // ============================================================================
    // CUSTOMER-FACING METHODS
    // ============================================================================

    @Override
    @Transactional(readOnly = true)
    public StockStatus getStockStatus(Long menuItemId) {
        MenuItem menuItem = getMenuItemOrThrow(menuItemId);
        LocationProduct catalogAssignment = catalogAssignment(menuItem);
        ProductInventory catalogInventory = catalogInventory(menuItem, false);
        if (catalogAssignment != null) {
            return catalogStockStatus(catalogInventory);
        }

        // UNLIMITED items don't have inventory tracking
        if (menuItem.getInventoryMode() == InventoryMode.UNLIMITED) {
            return StockStatus.UNLIMITED;
        }

        // For LIMITED items, check inventory
        Inventory inventory = inventoryRepository.findByMenuItemId(menuItemId)
            .orElseThrow(() -> new InventoryNotConfiguredException(menuItemId));

        if (inventory.isOutOfStock()) {
            return StockStatus.OUT_OF_STOCK;
        } else if (inventory.isLowStock()) {
            return StockStatus.LIMITED;
        } else {
            return StockStatus.AVAILABLE;
        }
    }

    @Override
    @Transactional(readOnly = true)
    public boolean isOrderable(Long menuItemId) {
        MenuItem menuItem = getMenuItemOrThrow(menuItemId);
        LocationProduct catalogAssignment = catalogAssignment(menuItem);
        if (catalogAssignment != null) {
            ProductInventory inventory = catalogInventory(menuItem, false);
            return Boolean.TRUE.equals(catalogAssignment.getProduct().getActive())
                    && Boolean.TRUE.equals(catalogAssignment.getVisible())
                    && Boolean.TRUE.equals(catalogAssignment.getAvailable())
                    && inventory != null && inventory.getAvailableQuantity() > 0;
        }

        // Soft-deleted items are never orderable
        if (Boolean.TRUE.equals(menuItem.getIsDeleted())) return false;

        // Hidden items are never orderable
        if (Boolean.TRUE.equals(menuItem.getIsHidden())) return false;

        // Explicitly marked unavailable by admin
        if (Boolean.FALSE.equals(menuItem.getAvailable())) return false;

        // UNLIMITED items are always orderable when not hidden
        if (menuItem.getInventoryMode() == InventoryMode.UNLIMITED) return true;

        // LIMITED items: orderable only when quantity > 0
        return inventoryRepository.findByMenuItemId(menuItemId)
                .map(inv -> inv.getAvailableQuantity() > 0)
                .orElse(false);
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, MenuItemAvailability> getAvailability(List<MenuItem> menuItems) {
        List<Long> limitedItemIds = menuItems.stream()
                .filter(item -> item.getInventoryMode() == InventoryMode.LIMITED)
                .map(MenuItem::getId)
                .toList();
        Map<Long, Inventory> inventoriesByItemId = limitedItemIds.isEmpty()
                ? Map.of()
                : inventoryRepository.findByMenuItemIds(limitedItemIds)
                .stream()
                .collect(Collectors.toMap(inventory -> inventory.getMenuItem().getId(), inventory -> inventory));

        Map<Long, MenuItemAvailability> availability = new HashMap<>();
        for (MenuItem item : menuItems) {
            if (catalogAssignment(item) != null) {
                ProductInventory inventory = catalogInventory(item, false);
                boolean orderable = isCatalogOrderable(item, inventory);
                StockStatus status = inventory == null || inventory.getAvailableQuantity() <= 0
                        ? StockStatus.OUT_OF_STOCK
                        : inventory.getAvailableQuantity() <= inventory.getLowStockThreshold()
                        ? StockStatus.LIMITED : StockStatus.AVAILABLE;
                availability.put(item.getId(), new MenuItemAvailability(orderable, status));
                continue;
            }
            boolean orderable = !Boolean.TRUE.equals(item.getIsDeleted())
                    && !Boolean.TRUE.equals(item.getIsHidden())
                    && !Boolean.FALSE.equals(item.getAvailable());

            if (item.getInventoryMode() == InventoryMode.UNLIMITED) {
                availability.put(item.getId(), new MenuItemAvailability(orderable, StockStatus.UNLIMITED));
                continue;
            }

            Inventory inventory = inventoriesByItemId.get(item.getId());
            if (inventory == null) {
                throw new InventoryNotConfiguredException(item.getId());
            }

            StockStatus status = inventory.isOutOfStock()
                    ? StockStatus.OUT_OF_STOCK
                    : inventory.isLowStock() ? StockStatus.LIMITED : StockStatus.AVAILABLE;
            availability.put(item.getId(), new MenuItemAvailability(
                    orderable && inventory.getAvailableQuantity() > 0,
                    status
            ));
        }
        return availability;
    }

    @Override
    @Transactional(readOnly = true)
    public void validateQuantityAvailable(Long menuItemId, Long requestedQuantity) {
        MenuItem menuItem = getMenuItemOrThrow(menuItemId);
        ProductInventory catalogInventory = catalogInventory(menuItem, false);
        if (catalogInventory != null) {
            if (requestedQuantity == null || requestedQuantity <= 0
                    || catalogInventory.getAvailableQuantity() < requestedQuantity
                    || !isCatalogOrderable(menuItem, catalogInventory)) {
                throw new InsufficientInventoryException(menuItemId, requestedQuantity,
                        catalogInventory.getAvailableQuantity());
            }
            return;
        }
        if (catalogAssignment(menuItem) != null) {
            throw new InsufficientInventoryException(menuItemId, requestedQuantity, 0L);
        }

        // UNLIMITED items have no stock restrictions
        if (menuItem.getInventoryMode() == InventoryMode.UNLIMITED) {
            return;
        }

        // For LIMITED items, validate inventory
        Inventory inventory = inventoryRepository.findByMenuItemId(menuItemId)
            .orElseThrow(() -> new InventoryNotConfiguredException(menuItemId));

        if (!inventory.hasSufficientQuantity(requestedQuantity)) {
            log.warn("Insufficient inventory for item {}. Requested: {}, Available: {}",
                menuItemId, requestedQuantity, inventory.getAvailableQuantity());
            throw new InsufficientInventoryException(menuItemId, requestedQuantity, inventory.getAvailableQuantity());
        }
    }

    @Override
    @Transactional(readOnly = true)
    public void validateOrderItems(List<OrderItemInventoryRequest> orderItems) {
        for (OrderItemInventoryRequest item : orderItems) {
            validateQuantityAvailable(item.getMenuItemId(), item.getQuantity());
        }
    }

    // ============================================================================
    // ORDER PROCESSING METHODS (CRITICAL FOR ATOMICITY)
    // ============================================================================

    @Override
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public void deductInventory(Long menuItemId, Long quantity, String orderId) {
        MenuItem menuItem = getMenuItemOrThrow(menuItemId);
        LocationProduct catalogAssignment = catalogAssignment(menuItem);
        if (catalogAssignment != null) {
            if (quantity == null || quantity <= 0) throw new InventoryOperationException("Deduction quantity must be positive");
            ProductInventory inventory = catalogInventory(menuItem, true);
            if (inventory == null || !isCatalogOrderable(menuItem, inventory)
                    || inventory.getAvailableQuantity() < quantity) {
                throw new InsufficientInventoryException(menuItemId, quantity,
                        inventory == null ? 0L : inventory.getAvailableQuantity());
            }
            long before = inventory.getAvailableQuantity();
            inventory.setAvailableQuantity(before - quantity);
            productInventoryRepository.save(inventory);
            recordCatalogMovement(catalogAssignment, "SALE", -quantity, before, before - quantity, "Order deduction", orderId);
            return;
        }

        // UNLIMITED items don't need inventory deduction
        if (menuItem.getInventoryMode() == InventoryMode.UNLIMITED) {
            log.debug("Item {} has unlimited inventory, skipping deduction", menuItemId);
            return;
        }

        // Validate quantity is positive
        if (quantity <= 0) {
            throw new InventoryOperationException("Deduction quantity must be positive");
        }

        // CRITICAL: Use pessimistic lock to prevent race conditions
        Inventory inventory = inventoryRepository.findByMenuItemIdWithLock(menuItemId)
            .orElseThrow(() -> new InventoryNotConfiguredException(menuItemId));

        // Validate sufficient quantity exists
        if (!inventory.hasSufficientQuantity(quantity)) {
            log.warn("Insufficient inventory for item {} during order deduction. Order: {}, Requested: {}, Available: {}",
                menuItemId, orderId, quantity, inventory.getAvailableQuantity());
            throw new InsufficientInventoryException(menuItemId, quantity, inventory.getAvailableQuantity());
        }

        // Store old quantity for audit
        Long oldQuantity = inventory.getAvailableQuantity();

        // Deduct quantity atomically
        inventory.setAvailableQuantity(inventory.getAvailableQuantity() - quantity);
        Long newQuantity = inventory.getAvailableQuantity();

        // Save inventory (optimistic lock will increment version)
        inventoryRepository.save(inventory);

        // Create audit entry
        createAuditEntry(
            menuItemId,
            InventoryAuditActionType.ORDER_DEDUCTION,
            oldQuantity,
            newQuantity,
            null, // system action, no user
            "Order deduction",
            orderId
        );

        log.info("Deducted inventory for item {} by quantity {}. Order: {}. New quantity: {}",
            menuItemId, quantity, orderId, newQuantity);
    }

    @Override
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public void restoreInventory(Long menuItemId, Long quantity, String orderId) {
        MenuItem menuItem = getMenuItemOrThrow(menuItemId);
        LocationProduct catalogAssignment = catalogAssignment(menuItem);
        if (catalogAssignment != null) {
            if (quantity == null || quantity <= 0) throw new InventoryOperationException("Restoration quantity must be positive");
            ProductInventory inventory = catalogInventory(menuItem, true);
            if (inventory == null) {
                throw new InventoryNotConfiguredException(menuItemId);
            }
            long before = inventory.getAvailableQuantity();
            inventory.setAvailableQuantity(before + quantity);
            productInventoryRepository.save(inventory);
            recordCatalogMovement(catalogAssignment, "RETURN", quantity, before, before + quantity,
                    "Order cancellation restoration", orderId);
            return;
        }

        // UNLIMITED items don't need inventory restoration
        if (menuItem.getInventoryMode() == InventoryMode.UNLIMITED) {
            log.debug("Item {} has unlimited inventory, skipping restoration", menuItemId);
            return;
        }

        // Validate quantity is positive
        if (quantity <= 0) {
            throw new InventoryOperationException("Restoration quantity must be positive");
        }

        // Use pessimistic lock
        Inventory inventory = inventoryRepository.findByMenuItemIdWithLock(menuItemId)
            .orElseThrow(() -> new InventoryNotConfiguredException(menuItemId));

        // Store old quantity for audit
        Long oldQuantity = inventory.getAvailableQuantity();

        // Restore quantity atomically
        inventory.setAvailableQuantity(inventory.getAvailableQuantity() + quantity);
        Long newQuantity = inventory.getAvailableQuantity();

        // Save inventory
        inventoryRepository.save(inventory);

        // Create audit entry
        createAuditEntry(
            menuItemId,
            InventoryAuditActionType.ORDER_CANCEL_RESTORE,
            oldQuantity,
            newQuantity,
            null, // system action
            "Order cancellation restoration",
            orderId
        );

        log.info("Restored inventory for item {} by quantity {}. Order: {}. New quantity: {}",
            menuItemId, quantity, orderId, newQuantity);
    }

    // ============================================================================
    // PRIVATE HELPER METHODS
    // ============================================================================


    /**
     * Create audit entry for inventory change.
     */
    private void createAuditEntry(Long menuItemId, InventoryAuditActionType actionType,
                                   Long oldQuantity, Long newQuantity, Long changedBy,
                                   String reason, String referenceId) {
        InventoryAudit audit = InventoryAudit.builder()
            .menuItemId(menuItemId)
            .actionType(actionType)
            .oldQuantity(oldQuantity)
            .newQuantity(newQuantity)
            .changedBy(changedBy)
            .reason(reason)
            .referenceId(referenceId)
            .createdAt(Instant.now())
            .build();

        inventoryAuditRepository.save(audit);
    }

    private LocationProduct catalogAssignment(MenuItem item) {
        if (locationProductRepository == null || item == null || item.getCatalogProduct() == null
                || item.getLocation() == null) return null;
        return locationProductRepository.findByProductIdAndLocationId(
                item.getCatalogProduct().getId(), item.getLocation().getId()).orElse(null);
    }

    private ProductInventory catalogInventory(MenuItem item, boolean lock) {
        LocationProduct assignment = catalogAssignment(item);
        if (assignment == null || productInventoryRepository == null) return null;
        return (lock ? productInventoryRepository.findByLocationProductIdForUpdate(assignment.getId())
                : productInventoryRepository.findByLocationProductId(assignment.getId())).orElse(null);
    }

    private boolean isCatalogOrderable(MenuItem item, ProductInventory inventory) {
        LocationProduct assignment = catalogAssignment(item);
        return assignment != null && inventory != null
                && Boolean.TRUE.equals(assignment.getProduct().getActive())
                && Boolean.TRUE.equals(assignment.getVisible())
                && Boolean.TRUE.equals(assignment.getAvailable())
                && inventory.getAvailableQuantity() > 0;
    }

    private StockStatus catalogStockStatus(ProductInventory inventory) {
        if (inventory == null || inventory.getAvailableQuantity() <= 0) {
            return StockStatus.OUT_OF_STOCK;
        }
        return inventory.getAvailableQuantity() <= inventory.getLowStockThreshold()
                ? StockStatus.LIMITED : StockStatus.AVAILABLE;
    }

    private void recordCatalogMovement(LocationProduct assignment, String type, long delta,
                                       long before, long after, String reason, String reference) {
        if (productMovementRepository == null) return;
        ProductInventoryMovement movement = new ProductInventoryMovement();
        movement.setLocationProduct(assignment);
        movement.setMovementType(type);
        movement.setQuantityDelta(delta);
        movement.setQuantityBefore(before);
        movement.setQuantityAfter(after);
        movement.setReason(reason);
        movement.setReferenceId(reference);
        productMovementRepository.save(movement);
    }

    /**
     * Get menu item or throw exception.
     */
    private MenuItem getMenuItemOrThrow(Long menuItemId) {
        return menuRepository.findById(menuItemId)
            .orElseThrow(() -> new IllegalArgumentException("Menu item not found: " + menuItemId));
    }

    // ============================================================================
    // ADMIN METHODS
    // ============================================================================

    @Override
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public InventoryStatusResponse updateInventory(InventoryUpdateRequest request, Long adminUserId) {
        MenuItem menuItem = getMenuItemOrThrow(request.getMenuItemId());

        // Only LIMITED items can have inventory updates
        if (menuItem.getInventoryMode() != InventoryMode.LIMITED) {
            throw new InventoryOperationException("Cannot update inventory for UNLIMITED items");
        }

        // Use pessimistic lock
        Inventory inventory = inventoryRepository.findByMenuItemIdWithLock(request.getMenuItemId())
            .orElseThrow(() -> new InventoryNotConfiguredException(request.getMenuItemId()));

        Long oldQuantity = inventory.getAvailableQuantity();
        Long newQuantity = oldQuantity;

        if (request.getQuantity() == null || request.getQuantity() < 0
                || (request.getOperation() != com.broandbro.qrapp.enums.InventoryOperation.SET && request.getQuantity() == 0))
            throw new InventoryOperationException("Invalid movement quantity");
        // Apply operation
        switch (request.getOperation()) {
            case ADD:
                try { newQuantity = Math.addExact(oldQuantity, request.getQuantity()); }
                catch (ArithmeticException e) { throw new InventoryOperationException("Quantity exceeds supported range"); }
                log.info("Admin {} added {} units to item {}. {} → {}",
                    adminUserId, request.getQuantity(), request.getMenuItemId(), oldQuantity, newQuantity);
                break;

            case REMOVE:
                if (request.getQuantity() > oldQuantity) {
                    throw new InventoryOperationException("Cannot remove more than available quantity");
                }
                newQuantity = oldQuantity - request.getQuantity();
                log.info("Admin {} removed {} units from item {}. {} → {}",
                    adminUserId, request.getQuantity(), request.getMenuItemId(), oldQuantity, newQuantity);
                break;

            case SET:
                if (request.getQuantity() < 0) {
                    throw new InventoryOperationException("Quantity cannot be negative");
                }
                newQuantity = request.getQuantity();
                log.info("Admin {} set quantity of item {} to {}. {} → {}",
                    adminUserId, request.getMenuItemId(), request.getQuantity(), oldQuantity, newQuantity);
                break;
        }

        // Update inventory
        inventory.setAvailableQuantity(newQuantity);
        inventoryRepository.save(inventory);

        // Create audit entry
        createAuditEntry(
            request.getMenuItemId(),
            request.getMovementType() != null ? request.getMovementType() : InventoryAuditActionType.MANUAL_UPDATE,
            oldQuantity,
            newQuantity,
            adminUserId,
            request.getReason() != null ? request.getReason() : "Manual admin update",
            request.getReferenceId()
        );

        return buildInventoryStatusResponse(menuItem, inventory);
    }

    @Override
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public List<InventoryStatusResponse> bulkUpdateInventory(List<InventoryUpdateRequest> requests, Long adminUserId) {
        return requests.stream()
            .map(request -> updateInventory(request, adminUserId))
            .collect(Collectors.toList());
    }

    // setManualOrderableOverride method removed - use isHidden field instead via direct API or admin endpoint

    // ============================================================================
    // QUERY METHODS
    // ============================================================================

    @Override
    @Transactional(readOnly = true)
    public Page<InventoryStatusResponse> getLowStockItems(Pageable pageable, Optional<List<Long>> locationScope) {
        ScopeParams scope = normalizeScope(locationScope);
        if (!scope.visible()) {
            return new PageImpl<>(List.of(), pageable, 0);
        }
        List<Inventory> lowStockItems = inventoryRepository.findLowStockItems(scope.all(), scope.ids());

        List<InventoryStatusResponse> responses = lowStockItems.stream()
            .map(inventory -> buildInventoryStatusResponse(inventory.getMenuItem(), inventory))
            .collect(Collectors.toList());

        // Apply pagination manually since findLowStockItems doesn't support it
        int start = (int) pageable.getOffset();
        int end = Math.min(start + pageable.getPageSize(), responses.size());
        List<InventoryStatusResponse> pageContent = start >= responses.size()
                ? List.of() : responses.subList(start, end);

        return new PageImpl<>(pageContent, pageable, responses.size());
    }

    @Override
    @Transactional(readOnly = true)
    public Page<InventoryStatusResponse> getOutOfStockItems(Pageable pageable, Optional<List<Long>> locationScope) {
        ScopeParams scope = normalizeScope(locationScope);
        if (!scope.visible()) {
            return new PageImpl<>(List.of(), pageable, 0);
        }
        List<Inventory> outOfStockItems = inventoryRepository.findOutOfStockItems(scope.all(), scope.ids());

        List<InventoryStatusResponse> responses = outOfStockItems.stream()
            .map(inventory -> buildInventoryStatusResponse(inventory.getMenuItem(), inventory))
            .collect(Collectors.toList());

        // Apply pagination manually
        int start = (int) pageable.getOffset();
        int end = Math.min(start + pageable.getPageSize(), responses.size());
        List<InventoryStatusResponse> pageContent = start >= responses.size()
                ? List.of() : responses.subList(start, end);

        return new PageImpl<>(pageContent, pageable, responses.size());
    }

    @Override
    @Transactional(readOnly = true)
    public Page<InventoryAuditResponse> getInventoryAuditTrail(Long menuItemId, Pageable pageable) {
        return inventoryAuditRepository.findByMenuItemId(menuItemId, pageable)
            .map(this::buildAuditResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<InventoryAuditResponse> getRecentInventoryChanges(Pageable pageable, Optional<List<Long>> locationScope) {
        if (pageable == null) {
            throw new IllegalArgumentException("Pageable cannot be null");
        }

        try {
            ScopeParams scope = normalizeScope(locationScope);
            if (!scope.visible()) {
                return new PageImpl<>(List.of(), pageable, 0);
            }
            List<InventoryAudit> audits = inventoryAuditRepository.findRecentAudits(pageable);
            List<InventoryAuditResponse> responses = audits.stream()
                .filter(audit -> scope.all() || isAuditWithinScope(audit, scope.ids()))
                .map(this::buildAuditResponse)
                .collect(Collectors.toList());

            return new PageImpl<>(responses, pageable, responses.size());
        } catch (Exception e) {
            log.error("Error fetching recent inventory changes", e);
            throw new InventoryOperationException("Failed to fetch recent inventory changes: " + e.getMessage(), e);
        }
    }

    /**
     * True when the menu item referenced by an audit entry belongs to one of the
     * accessible locations. Missing menu items (e.g. deleted) are excluded from a
     * restricted scope.
     */
    private boolean isAuditWithinScope(InventoryAudit audit, List<Long> locationIds) {
        return menuRepository.findById(audit.getMenuItemId())
                .map(MenuItem::getLocation)
                .filter(Objects::nonNull)
                .map(location -> locationIds.contains(location.getId()))
                .orElse(false);
    }

    @Override
    @Transactional(readOnly = true)
    public InventoryStatusResponse getInventoryStatus(Long menuItemId) {
        MenuItem menuItem = getMenuItemOrThrow(menuItemId);

        LocationProduct catalogAssignment = catalogAssignment(menuItem);
        ProductInventory catalogInventory = catalogInventory(menuItem, false);
        if (catalogAssignment != null) {
            return InventoryStatusResponse.builder()
                    .menuItemId(menuItemId)
                    .itemName(menuItem.getName())
                    .stockStatus(catalogStockStatus(catalogInventory))
                    .available(isCatalogOrderable(menuItem, catalogInventory))
                    .version(catalogInventory == null ? null : catalogInventory.getVersion())
                    .lastUpdatedAt(catalogInventory == null || catalogInventory.getUpdatedAt() == null
                            ? null : catalogInventory.getUpdatedAt().toString())
                    .build();
        }

        if (menuItem.getInventoryMode() == InventoryMode.UNLIMITED) {
            return InventoryStatusResponse.builder()
                .menuItemId(menuItemId)
                .itemName(menuItem.getName())
                .stockStatus(StockStatus.UNLIMITED)
                .available(isOrderable(menuItemId))
                .build();
        }

        Inventory inventory = inventoryRepository.findByMenuItemId(menuItemId)
            .orElseThrow(() -> new InventoryNotConfiguredException(menuItemId));

        return buildInventoryStatusResponse(menuItem, inventory);
    }

    // ============================================================================
    // RESPONSE BUILDER METHODS
    // ============================================================================

    private InventoryStatusResponse buildInventoryStatusResponse(MenuItem menuItem, Inventory inventory) {
        StockStatus status;
        if (inventory.isOutOfStock()) {
            status = StockStatus.OUT_OF_STOCK;
        } else if (inventory.isLowStock()) {
            status = StockStatus.LIMITED;
        } else {
            status = StockStatus.AVAILABLE;
        }

        return InventoryStatusResponse.builder()
            .menuItemId(menuItem.getId())
            .itemName(menuItem.getName())
            .stockStatus(status)
            .available(!Boolean.TRUE.equals(menuItem.getIsHidden()) && !inventory.isOutOfStock())
            .version(inventory.getVersion())
            .lastUpdatedAt(inventory.getLastUpdatedAt().toString())
            .build();
    }

    private InventoryAuditResponse buildAuditResponse(InventoryAudit audit) {
        MenuItem menuItem = menuRepository.findById(audit.getMenuItemId()).orElse(null);

        return InventoryAuditResponse.builder()
            .id(audit.getId())
            .menuItemId(audit.getMenuItemId())
            .itemName(menuItem != null ? menuItem.getName() : "Unknown")
            .actionType(audit.getActionType())
            .oldQuantity(audit.getOldQuantity())
            .newQuantity(audit.getNewQuantity())
            .changedBy(audit.getChangedBy())
            .reason(audit.getReason())
            .referenceId(audit.getReferenceId())
            .createdAt(audit.getCreatedAt())
            .build();
    }

    // ============================================================================
    // ADMIN INVENTORY MANAGEMENT SCREEN IMPLEMENTATIONS
    // ============================================================================

    @Override
    @Transactional(readOnly = true)
    public Page<AdminInventoryItemResponse> getInventoryItems(InventoryItemFilter filter, Pageable pageable,
                                                              Optional<List<Long>> locationScope) {
        String search       = (filter.getSearch() != null && !filter.getSearch().isBlank())
                              ? filter.getSearch().trim() : null;
        boolean lowStockOnly = Boolean.TRUE.equals(filter.getLowStockOnly());

        ScopeParams scope = normalizeScope(locationScope);
        if (!scope.visible()) {
            return new PageImpl<>(List.of(), pageable, 0);
        }

        return inventoryRepository.findLimitedItemsWithFilters(
                        filter.getInventoryMode(),
                        search,
                        filter.getIsHidden(),
                        Boolean.TRUE.equals(filter.getInStockOnly()),
                        lowStockOnly,
                        scope.all(),
                        scope.ids(),
                        pageable)
                .map(this::toAdminInventoryItemResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public Long getMenuItemLocationId(Long menuItemId) {
        MenuItem menuItem = getMenuItemOrThrow(menuItemId);
        return menuItem.getLocation() != null ? menuItem.getLocation().getId() : null;
    }

    /**
     * Normalises the dashboard location scope ({@code Optional<List<Long>>}) into
     * flat query parameters:
     * <ul>
     *   <li>{@code all == true} — no location filter (SUPER_ADMIN / "All Locations").</li>
     *   <li>{@code ids} — never empty; a sentinel {@code -1} is used when
     *       {@code all} is true so the SQL {@code IN} clause always parses.</li>
     *   <li>{@code visible == false} — the caller can access no location; callers
     *       should short-circuit to an empty result.</li>
     * </ul>
     */
    private record ScopeParams(boolean all, List<Long> ids, boolean visible) {}

    private static ScopeParams normalizeScope(Optional<List<Long>> scope) {
        if (scope == null || scope.isEmpty()) {
            return new ScopeParams(true, List.of(-1L), true);
        }
        List<Long> ids = scope.get();
        if (ids.isEmpty()) {
            return new ScopeParams(false, List.of(-1L), false);
        }
        return new ScopeParams(false, List.copyOf(ids), true);
    }

    /**
     * Unified update: applies only non-null fields in one transaction.
     *
     * Dependency rule:
     *   quantity present  → isItemInStock AUTO-DERIVED  (qty > 0 = true, 0 = false)
     *   quantity absent   → isItemInStock applied as manual override if present
     */
    @Override
    @Transactional
    public AdminInventoryItemResponse updateItem(Long menuItemId,
                                                  AdminInventoryUpdateRequest request,
                                                  String changedByName) {
        MenuItem menuItem = getMenuItemOrThrow(menuItemId);
        boolean menuItemDirty = false;

        // ------------------------------------------------------------------
        // 1. QUANTITY  (+ auto-derive isItemInStock)
        // ------------------------------------------------------------------
        if (request.getQuantity() != null) {
            if (menuItem.getInventoryMode() != InventoryMode.LIMITED) {
                throw new InventoryOperationException(
                        "Cannot set quantity for item with inventoryMode = " + menuItem.getInventoryMode());
            }

            Inventory inventory = inventoryRepository.findByMenuItemIdWithLock(menuItemId)
                    .orElseThrow(() -> new InventoryNotConfiguredException(menuItemId));

            Long oldQty = inventory.getAvailableQuantity();
            Long newQty = request.getQuantity();
            inventory.setAvailableQuantity(newQty);
            inventoryRepository.save(inventory);


            createNamedAuditEntry(menuItemId, InventoryAuditActionType.SET_QUANTITY,
                    oldQty, newQty, changedByName,
                    request.getReason() != null ? request.getReason() : "Admin set quantity");

            log.info("Admin [{}] set quantity for item {} : {} → {}", changedByName, menuItemId, oldQty, newQty);
        }

        // ------------------------------------------------------------------
        // 2. LOW STOCK THRESHOLD
        // ------------------------------------------------------------------
        if (request.getLowStockThreshold() != null) {
            if (menuItem.getInventoryMode() != InventoryMode.LIMITED) {
                throw new InventoryOperationException(
                        "Cannot set low stock threshold for UNLIMITED item");
            }
            Inventory inventory = inventoryRepository.findByMenuItemIdWithLock(menuItemId)
                    .orElseThrow(() -> new InventoryNotConfiguredException(menuItemId));
            inventory.setLowStockThreshold(request.getLowStockThreshold());
            inventoryRepository.save(inventory);
            log.info("Admin [{}] updated lowStockThreshold for item {} to {}",
                    changedByName, menuItemId, request.getLowStockThreshold());
        }

        // ------------------------------------------------------------------
        // 3. VISIBILITY
        // ------------------------------------------------------------------
        if (request.getIsHidden() != null) {
            boolean oldHidden = Boolean.TRUE.equals(menuItem.getIsHidden());
            boolean newHidden = request.getIsHidden();
            menuItem.setIsHidden(newHidden);
            menuItemDirty = true;

            createNamedAuditEntry(menuItemId, InventoryAuditActionType.VISIBILITY_CHANGE,
                    oldHidden ? 1L : 0L, newHidden ? 1L : 0L, changedByName,
                    newHidden ? "Item hidden by admin" : "Item unhidden by admin");

            log.info("Admin [{}] set isHidden={} for item {}", changedByName, newHidden, menuItemId);
        }

        if (menuItemDirty) {
            menuRepository.save(menuItem);
        }

        // Return fresh snapshot
        return inventoryRepository.findByMenuItemId(menuItemId)
                .map(this::toAdminInventoryItemResponse)
                .orElseGet(() -> buildResponseWithoutInventory(menuItem));
    }

    // ============================================================================
    // PRIVATE HELPERS FOR ADMIN METHODS
    // ============================================================================

    private void createNamedAuditEntry(Long menuItemId, InventoryAuditActionType actionType,
                                       Long oldQuantity, Long newQuantity,
                                       String changedByName, String reason) {
        InventoryAudit audit = InventoryAudit.builder()
                .menuItemId(menuItemId)
                .actionType(actionType)
                .oldQuantity(oldQuantity)
                .newQuantity(newQuantity)
                .changedByName(changedByName)
                .reason(reason)
                .createdAt(Instant.now())
                .build();
        inventoryAuditRepository.save(audit);
    }

    private AdminInventoryItemResponse toAdminInventoryItemResponse(Inventory inventory) {
        MenuItem m = inventory.getMenuItem();
        boolean hidden = Boolean.TRUE.equals(m.getIsHidden());
        boolean orderable = !hidden && inventory.getAvailableQuantity() > 0;
        return AdminInventoryItemResponse.builder()
                .menuItemId(m.getId())
                .itemName(m.getName())
                .availableQuantity(inventory.getAvailableQuantity())
                .lowStockThreshold(inventory.getLowStockThreshold())
                .isLowStock(inventory.isLowStock())
                .isHidden(hidden)
                .isOrderable(orderable)
                .version(inventory.getVersion())
                .updatedAt(inventory.getLastUpdatedAt())
                .build();
    }

    private AdminInventoryItemResponse buildResponseWithoutInventory(MenuItem m) {
        boolean hidden = Boolean.TRUE.equals(m.getIsHidden());
        return AdminInventoryItemResponse.builder()
                .menuItemId(m.getId())
                .itemName(m.getName())
                .isHidden(hidden)
                // UNLIMITED items are always orderable when not hidden
                .isOrderable(!hidden)
                .build();
    }
}
