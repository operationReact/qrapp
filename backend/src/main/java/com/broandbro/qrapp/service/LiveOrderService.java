package com.broandbro.qrapp.service;

import com.broandbro.qrapp.dto.LiveOrderResponse;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.Order;
import com.broandbro.qrapp.entity.OrderItem;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.enums.PaymentMethod;
import com.broandbro.qrapp.enums.ProductType;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.repository.OrderItemRepository;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.time.BusinessTime;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The orders a customer is waiting for now. Asked for every few seconds, so it never loads their whole history. */
@Service
@RequiredArgsConstructor
public class LiveOrderService {
    private static final List<OrderStatus> SHOWN =
            List.of(OrderStatus.ORDER_PLACED, OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.CANCELLED);
    // An order the stall forgot to close must not follow the customer around for days.
    private static final Duration FORGOTTEN = Duration.ofHours(12);
    private static final Duration FORGOTTEN_READY = Duration.ofHours(3);
    private static final Duration CANCELLED_NOTICE = Duration.ofMinutes(30);

    private final OrderRepository orders;
    private final OrderItemRepository orderItems;
    private final MenuRepository menu;

    @Transactional(readOnly = true)
    public List<LiveOrderResponse> forCustomer(User user) {
        return forCustomer(user, BusinessTime.now());
    }

    List<LiveOrderResponse> forCustomer(User user, LocalDateTime now) {
        List<Order> live = orders.findRecentForCustomer(user.getId(), user.getPhone(), SHOWN,
                        now.minus(FORGOTTEN), now.toLocalDate().atStartOfDay())
                .stream().filter(order -> isLive(order, now)).toList();
        if (live.isEmpty()) return List.of();

        Map<Long, List<OrderItem>> lines = orderItems.findAllByOrderIdIn(live.stream().map(Order::getId).toList())
                .stream().collect(Collectors.groupingBy(OrderItem::getOrderId));
        Map<Long, MenuItem> dishes = menu.findAllById(lines.values().stream().flatMap(List::stream).map(OrderItem::getItemId).distinct().toList())
                .stream().collect(Collectors.toMap(MenuItem::getId, item -> item));
        return live.stream().map(order -> describe(order, lines.getOrDefault(order.getId(), List.of()), dishes, now)).toList();
    }

    private static boolean isLive(Order order, LocalDateTime now) {
        LocalDateTime changed = changedAt(order);
        if (order.getStatus() == OrderStatus.CANCELLED) {
            // The customer needs telling only when somebody else cancelled it.
            boolean byCustomer = order.getCancelledBy() != null && order.getCancelledBy().startsWith("CUSTOMER:");
            // A checkout that was never paid was not an order to the customer either.
            boolean neverPaid = "SYSTEM".equals(order.getCancelledBy()) && "PENDING".equalsIgnoreCase(order.getPaymentStatus());
            return !byCustomer && !neverPaid && order.getCancelledAt() != null && order.getCancelledAt().isAfter(now.minus(CANCELLED_NOTICE));
        }
        if (!reachedKitchen(order)) return false;
        if (order.getStatus() == OrderStatus.READY) return changed.isAfter(now.minus(FORGOTTEN_READY));
        // An accepted pre-order joins in on its pickup day, not before.
        if (order.isPreOrder()) return order.getScheduledAt() != null && order.getScheduledAt().toLocalDate().equals(now.toLocalDate());
        return order.getCreatedAt() != null && order.getCreatedAt().isAfter(now.minus(FORGOTTEN));
    }

    /** The same rule the kitchen queue uses: an online payment that never finished is not an order yet. */
    private static boolean reachedKitchen(Order order) {
        if (isPaid(order)) return true;
        return "PENDING".equalsIgnoreCase(order.getPaymentStatus())
                && (order.getPaymentMethod() == PaymentMethod.PAY_AT_STALL || order.getPaymentMethod() == PaymentMethod.WALLET);
    }

    private static boolean isPaid(Order order) { return "PAID".equalsIgnoreCase(order.getPaymentStatus()); }

    private static LocalDateTime changedAt(Order order) {
        return order.getLastStatusChangedAt() != null ? order.getLastStatusChangedAt() : order.getCreatedAt();
    }

    private static LiveOrderResponse describe(Order order, List<OrderItem> lines, Map<Long, MenuItem> dishes, LocalDateTime now) {
        List<LiveOrderResponse.Item> items = lines.stream().map(line -> {
            MenuItem dish = dishes.get(line.getItemId());
            return dish == null ? new LiveOrderResponse.Item("Item", line.getQuantity(), null, null, false, line.getReadyAt() != null)
                    : new LiveOrderResponse.Item(dish.getName(), line.getQuantity(), dish.getImageUrl(),
                            dish.getCategory() == null ? null : dish.getCategory().getName(),
                            dish.getProductType() == ProductType.RETAIL_PRODUCT, line.getReadyAt() != null);
        }).toList();
        return new LiveOrderResponse(order.getId(), order.getOrderNumber(), order.getStatus(), isPaid(order), order.getGrandTotal(),
                order.getLocation() == null ? null : order.getLocation().getId(),
                order.getLocation() == null ? null : order.getLocation().getName(),
                order.getCreatedAt(), order.getStartedAt(), order.getReadyAt(), order.isPreOrder() ? order.getScheduledAt() : null,
                Math.max(0, Duration.between(changedAt(order), now).toSeconds()), items);
    }
}
