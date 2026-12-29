package com.broandbro.qrapp.promotion.repository;

import com.broandbro.qrapp.promotion.entity.PromotionUsage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface PromotionUsageRepository extends JpaRepository<PromotionUsage, Long> {

    /** A cancelled order gives its use back. */
    @Query("""
        SELECT COUNT(u) FROM PromotionUsage u WHERE u.promotionId = :promotionId
          AND NOT EXISTS (SELECT o.id FROM Order o WHERE o.id = u.orderId AND o.status = com.broandbro.qrapp.enums.OrderStatus.CANCELLED)
        """)
    long countByPromotionId(@Param("promotionId") Long promotionId);

    @Query("""
        SELECT COUNT(u) FROM PromotionUsage u WHERE u.promotionId = :promotionId AND u.userId = :userId
          AND NOT EXISTS (SELECT o.id FROM Order o WHERE o.id = u.orderId AND o.status = com.broandbro.qrapp.enums.OrderStatus.CANCELLED)
        """)
    long countByPromotionIdAndUserId(@Param("promotionId") Long promotionId, @Param("userId") Long userId);

    /** Any order at all, cancelled ones included: these records can't lose their promotion. */
    boolean existsByPromotionId(Long promotionId);

    boolean existsByPromotionIdAndOrderId(Long promotionId, Long orderId);
}

