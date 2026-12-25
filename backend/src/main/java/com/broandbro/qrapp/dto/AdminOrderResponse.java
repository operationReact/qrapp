package com.broandbro.qrapp.dto;

import com.broandbro.qrapp.enums.OrderPriority;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.enums.PaymentMethod;
import lombok.Data;

import java.time.LocalDateTime;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

@Data
public class AdminOrderResponse {
    private Long id;
    private Long locationId;
    private String locationName;
    /** Human-readable order number e.g. BB-20260515-001 */
    private String orderNumber;
    private String phone;
    /** Display name of the customer (from users table) */
    private String userName;
    private Long userId;
    private OrderStatus status;
    private String paymentStatus;
    private PaymentMethod paymentMethod;
    private LocalDateTime createdAt;
    private LocalDateTime lastStatusChangedAt;
    private LocalDateTime startedAt;
    private LocalDateTime readyAt;
    private LocalDateTime completedAt;
    private LocalDateTime scheduledAt;
    private boolean preOrder;
    private double total;
    /** Sum of item quantities across the order. */
    private int totalItems;
    private BigDecimal baseAmount;
    private BigDecimal discountAmount;
    private BigDecimal taxableAmount;
    private BigDecimal cgstAmount;
    private BigDecimal sgstAmount;
    private BigDecimal igstAmount;
    private BigDecimal totalTax;
    private BigDecimal customerPaid;
    private boolean invoiceAvailable;
    private String cancelReason;
    private LocalDateTime cancelledAt;
    private String cancelledBy;
    /** NOT_REQUIRED, REFUNDED or MANUAL_REQUIRED; null when the order was never cancelled. */
    private String refundStatus;
    private BigDecimal refundAmount;
    private String refundReference;
    /** Why the latest refund failed or needs manual action; null once it has succeeded. */
    private String refundFailureReason;
    private String adminNote;
    private String assignedAdmin;
    private boolean live;
    private boolean delayed;
    private long ageMinutes;
    private long stageAgeMinutes;
    private List<OrderStatus> availableTransitions = new ArrayList<>();
    private List<ItemSummary> items = new ArrayList<>();
    private List<HistoryEntry> history = new ArrayList<>();
    /** Every refund attempt for the order, newest first. */
    private List<RefundAttemptResponse> refunds = new ArrayList<>();

    @Data
    public static class ItemSummary {
        /** The order line, which is what gets ticked off; the same dish can be on two lines. */
        private Long lineId;
        /** True once the kitchen finished this item. */
        private boolean ready;
        private Long itemId;
        private String name;
        private double price;
        private int quantity;
        private double subtotal;
        private String imageUrl;
        private Boolean isVeg;
        /** Menu category name (e.g. "Breads", "Beverages") — reuses the already-eager-fetched Category. */
        private String category;
        /** Category image used as a fallback when the item has no image of its own. */
        private String categoryImageUrl;
    }

    @Data
    public static class HistoryEntry {
        private OrderStatus previousStatus;
        private OrderStatus newStatus;
        private String changedBy;
        private Long performedByUserId;
        private String note;
        private String reason;
        private String actionType;
        private LocalDateTime changedAt;
    }
}
