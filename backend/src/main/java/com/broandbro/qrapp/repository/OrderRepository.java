package com.broandbro.qrapp.repository;

import com.broandbro.qrapp.entity.Order;
import com.broandbro.qrapp.enums.OrderStatus;
import com.broandbro.qrapp.enums.PaymentMethod;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface OrderRepository extends JpaRepository<Order, Long>, JpaSpecificationExecutor<Order> {
    @Query("SELECT o FROM Order o LEFT JOIN FETCH o.location WHERE o.id = :id")
    Optional<Order> findByIdWithLocation(@Param("id") Long id);

    /** Row lock for state changes that must not interleave (cancel, refund, support request). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM Order o WHERE o.id = :id")
    Optional<Order> findByIdForUpdate(@Param("id") Long id);
    Page<Order> findByLocationIdIn(Collection<Long> locationIds, Pageable pageable);
    Page<Order> findByLocationId(Long locationId, Pageable pageable);

    Optional<Order> findByRazorpayOrderId(String razorpayOrderId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM Order o WHERE o.razorpayOrderId = :razorpayOrderId")
    Optional<Order> findByRazorpayOrderIdForUpdate(@Param("razorpayOrderId") String razorpayOrderId);
    Page<Order> findAllByStatus(OrderStatus status, Pageable pageable);
    List<Order> findAllByUserIdOrderByCreatedAtDescIdDesc(Long userId);
    List<Order> findAllByPhoneOrderByCreatedAtDescIdDesc(String phone);
    /** A customer's orders placed since {@code since}, or due for pickup since {@code pickupSince}. */
    @Query("SELECT o FROM Order o LEFT JOIN FETCH o.location WHERE (o.userId = :userId OR o.phone = :phone) AND o.status IN :statuses "
            + "AND (o.createdAt >= :since OR o.scheduledAt >= :pickupSince) ORDER BY o.createdAt ASC, o.id ASC")
    List<Order> findRecentForCustomer(@Param("userId") Long userId, @Param("phone") String phone,
            @Param("statuses") Collection<OrderStatus> statuses, @Param("since") LocalDateTime since,
            @Param("pickupSince") LocalDateTime pickupSince);

    List<Order> findAllByStatusInOrderByCreatedAtAscIdAsc(Collection<OrderStatus> statuses, Pageable pageable);

    /** Same as above but strictly excludes pre-orders (for kitchen queue). */
    List<Order> findAllByStatusInAndPreOrderFalseOrderByCreatedAtAscIdAsc(Collection<OrderStatus> statuses, Pageable pageable);

    /** Location-scoped live queue (kitchen). location.id must be in the supplied set. */
    List<Order> findAllByStatusInAndPreOrderFalseAndLocationIdInOrderByCreatedAtAscIdAsc(
            Collection<OrderStatus> statuses, Collection<Long> locationIds, Pageable pageable);

    /**
     * Kitchen-eligible orders: Only PAID online orders or PAY_AT_STALL orders can enter kitchen.
     * PENDING/FAILED/CANCELLED online orders are excluded.
     * Global scope (super admin, no location filter).
     */
    @Query("SELECT o FROM Order o WHERE o.preOrder = false AND o.status IN :statuses AND (o.paymentStatus = 'PAID' OR (o.paymentStatus IS NOT NULL AND UPPER(o.paymentStatus) = 'PENDING' AND o.paymentMethod IN :codPaymentMethods)) ORDER BY o.createdAt ASC, o.id ASC")
    List<Order> findKitchenEligibleOrdersByStatusInOrderByCreatedAtAscIdAsc(
           @Param("statuses") Collection<OrderStatus> statuses,
           @Param("codPaymentMethods") Collection<PaymentMethod> codPaymentMethods,
           Pageable pageable);

    /**
     * Kitchen-eligible orders scoped to specific locations.
     * Only PAID online orders or PAY_AT_STALL/WALLET orders can enter kitchen.
     */
    @Query("SELECT o FROM Order o WHERE o.preOrder = false AND o.status IN :statuses AND o.location.id IN :locationIds AND (o.paymentStatus = 'PAID' OR (o.paymentStatus IS NOT NULL AND UPPER(o.paymentStatus) = 'PENDING' AND o.paymentMethod IN :codPaymentMethods)) ORDER BY o.createdAt ASC, o.id ASC")
    List<Order> findKitchenEligibleOrdersByStatusInAndLocationIdInOrderByCreatedAtAscIdAsc(
            @Param("statuses") Collection<OrderStatus> statuses,
            @Param("locationIds") Collection<Long> locationIds,
            @Param("codPaymentMethods") Collection<PaymentMethod> codPaymentMethods,
            Pageable pageable);

    long countByPreOrderFalse();
    long countByStatusAndPreOrderFalse(OrderStatus status);
    long countByStatusInAndPreOrderFalse(Collection<OrderStatus> statuses);
    long countByPaymentStatusIgnoreCaseAndPreOrderFalse(String paymentStatus);
    long countByCompletedAtGreaterThanEqualAndCompletedAtLessThanAndPreOrderFalse(
            LocalDateTime from,
            LocalDateTime to);

    // ── Location-scoped dashboard counters ────────────────────────────────────
    long countByPreOrderFalseAndLocationIdIn(Collection<Long> locationIds);
    long countByStatusAndPreOrderFalseAndLocationIdIn(OrderStatus status, Collection<Long> locationIds);
    long countByStatusInAndPreOrderFalseAndLocationIdIn(Collection<OrderStatus> statuses, Collection<Long> locationIds);
    long countByPaymentStatusIgnoreCaseAndPreOrderFalseAndLocationIdIn(String paymentStatus, Collection<Long> locationIds);

    // Live counters use the same kitchen-eligibility rule as findKitchenEligibleOrders*, so counts match the queue.
    @Query("SELECT COUNT(o) FROM Order o WHERE o.preOrder = false AND o.status IN :statuses AND (o.paymentStatus = 'PAID' OR (o.paymentStatus IS NOT NULL AND UPPER(o.paymentStatus) = 'PENDING' AND o.paymentMethod IN :codPaymentMethods))")
    long countKitchenEligibleByStatusIn(
            @Param("statuses") Collection<OrderStatus> statuses,
            @Param("codPaymentMethods") Collection<PaymentMethod> codPaymentMethods);

    @Query("SELECT COUNT(o) FROM Order o WHERE o.preOrder = false AND o.status IN :statuses AND o.location.id IN :locationIds AND (o.paymentStatus = 'PAID' OR (o.paymentStatus IS NOT NULL AND UPPER(o.paymentStatus) = 'PENDING' AND o.paymentMethod IN :codPaymentMethods))")
    long countKitchenEligibleByStatusInAndLocationIdIn(
            @Param("statuses") Collection<OrderStatus> statuses,
            @Param("locationIds") Collection<Long> locationIds,
            @Param("codPaymentMethods") Collection<PaymentMethod> codPaymentMethods);
    long countByCompletedAtGreaterThanEqualAndCompletedAtLessThanAndPreOrderFalseAndLocationIdIn(
            LocalDateTime from,
            LocalDateTime to,
            Collection<Long> locationIds);

    @Query(value = """
            SELECT AVG(EXTRACT(EPOCH FROM (completed_at - created_at)) / 60.0)
            FROM orders
            WHERE pre_order = FALSE
              AND created_at IS NOT NULL
              AND completed_at IS NOT NULL
              AND completed_at >= :from
              AND completed_at < :to
            """, nativeQuery = true)
    Double averageFulfillmentMinutes(
            @Param("from") LocalDateTime from,
            @Param("to") LocalDateTime to);

    @Query(value = """
            SELECT AVG(EXTRACT(EPOCH FROM (completed_at - created_at)) / 60.0)
            FROM orders
            WHERE pre_order = FALSE
              AND created_at IS NOT NULL
              AND completed_at IS NOT NULL
              AND completed_at >= :from
              AND completed_at < :to
              AND location_id IN (:locationIds)
            """, nativeQuery = true)
    Double averageFulfillmentMinutesForLocations(
            @Param("from") LocalDateTime from,
            @Param("to") LocalDateTime to,
            @Param("locationIds") Collection<Long> locationIds);

    @Query(value = """
            SELECT COUNT(*)
            FROM orders
            WHERE pre_order = FALSE
              AND (
                    (status = 'ORDER_PLACED'
                     AND COALESCE(last_status_changed_at, created_at)
                         <= CURRENT_TIMESTAMP - INTERVAL '5 minutes')
                 OR (status = 'PREPARING'
                     AND COALESCE(last_status_changed_at, created_at)
                         <= CURRENT_TIMESTAMP - INTERVAL '15 minutes')
              )
              AND (
                   payment_status = 'PAID'
                   OR (payment_status = 'PENDING'
                       AND payment_method IN ('PAY_AT_STALL', 'WALLET'))
              )
            """, nativeQuery = true)
    long countDelayedLiveOrders();

    @Query(value = """
            SELECT COUNT(*)
            FROM orders
            WHERE pre_order = FALSE
              AND location_id IN (:locationIds)
              AND (
                    (status = 'ORDER_PLACED'
                     AND COALESCE(last_status_changed_at, created_at)
                         <= CURRENT_TIMESTAMP - INTERVAL '5 minutes')
                 OR (status = 'PREPARING'
                     AND COALESCE(last_status_changed_at, created_at)
                         <= CURRENT_TIMESTAMP - INTERVAL '15 minutes')
              )
              AND (
                   payment_status = 'PAID'
                   OR (payment_status = 'PENDING'
                       AND payment_method IN ('PAY_AT_STALL', 'WALLET'))
              )
            """, nativeQuery = true)
    long countDelayedLiveOrdersForLocations(@Param("locationIds") Collection<Long> locationIds);

    long countByUserId(Long userId);

    @Query("SELECT MAX(o.createdAt) FROM Order o WHERE o.userId = :userId")
    Optional<LocalDateTime> findLastOrderAtByUserId(@Param("userId") Long userId);

    /** Orders that count as this customer's: not cancelled, and paid or payable at the stall. */
    @Query("""
        SELECT COUNT(o) FROM Order o WHERE o.userId = :userId AND o.status <> com.broandbro.qrapp.enums.OrderStatus.CANCELLED
          AND (o.paymentStatus = 'PAID' OR o.paymentMethod = com.broandbro.qrapp.enums.PaymentMethod.PAY_AT_STALL
               OR o.paymentMethod = com.broandbro.qrapp.enums.PaymentMethod.WALLET)
        """)
    long countPlacedByUserId(@Param("userId") Long userId);

    @Query("""
        SELECT MAX(o.createdAt) FROM Order o WHERE o.userId = :userId AND o.status <> com.broandbro.qrapp.enums.OrderStatus.CANCELLED
          AND (o.paymentStatus = 'PAID' OR o.paymentMethod = com.broandbro.qrapp.enums.PaymentMethod.PAY_AT_STALL
               OR o.paymentMethod = com.broandbro.qrapp.enums.PaymentMethod.WALLET)
        """)
    Optional<LocalDateTime> findLastPlacedAtByUserId(@Param("userId") Long userId);

    /** Sum of grandTotal for all COMPLETED orders for a given user */
    @Query("SELECT COALESCE(SUM(o.grandTotal), 0) FROM Order o WHERE o.userId = :userId AND o.status = 'COMPLETED'")
    BigDecimal sumLifetimeSpendByUserId(@Param("userId") Long userId);

    @Query("select count(o) from Order o where o.preOrder = true and o.location.id = :locationId and o.scheduledAt = :pickup and o.status <> :cancelled and o.id <> :excluded")
    long countPreOrderReservations(@Param("locationId") Long locationId, @Param("pickup") LocalDateTime pickup,
            @Param("cancelled") OrderStatus cancelled, @Param("excluded") Long excluded);

    /** All pre-orders scheduled within a time range, sorted by scheduled time */
    @Query("SELECT o FROM Order o WHERE o.preOrder = true AND o.scheduledAt BETWEEN :from AND :to ORDER BY o.scheduledAt ASC")
    List<Order> findPreOrdersScheduledBetween(@Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    /** Count pre-orders by status */
    long countByPreOrderTrueAndStatus(com.broandbro.qrapp.enums.OrderStatus status);

    /** Clear location for orders when location is deleted. */
    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE Order o SET o.location = null WHERE o.location.id = :locationId")
    void clearLocationForOrders(@Param("locationId") Long locationId);
}
