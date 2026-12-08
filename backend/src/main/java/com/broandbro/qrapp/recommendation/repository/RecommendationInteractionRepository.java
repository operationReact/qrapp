package com.broandbro.qrapp.recommendation.repository;

import com.broandbro.qrapp.recommendation.entity.RecommendationInteraction;
import com.broandbro.qrapp.recommendation.enums.InteractionType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

/**
 * Repository for {@link RecommendationInteraction}.
 *
 * <p>All analytics queries include {@code restaurant_id} as the first predicate
 * to enforce strict multi-vendor data isolation.
 */
@Repository
public interface RecommendationInteractionRepository extends JpaRepository<RecommendationInteraction, Long> {

    // ── Aggregate counts (restaurant-scoped) ─────────────────────────────────

    long countByRestaurantIdAndInteractionType(Long restaurantId, InteractionType type);

    long countByRestaurantIdAndInteractionTypeAndCreatedAtBetween(
            Long restaurantId, InteractionType type, Instant from, Instant to);

    // ── Per-pairing analytics (restaurant-scoped) ────────────────────────────

    /**
     * Returns per-pairing view / acceptance / rejection counts for a given restaurant.
     *
     * <p>Each row represents one unique (sourceItem, recommendedItem) pair.
     * Sorted by views DESC by default — callers may re-sort after fetching.
     *
     * <p>Uses a Spring Data projection interface {@link PairingStatProjection}
     * to avoid full entity loading.
     */
    @Query("""
           SELECT ri.sourceItem.id               AS sourceItemId,
                  ri.sourceItem.name              AS sourceItemName,
                  ri.recommendedItem.id           AS recommendedItemId,
                  ri.recommendedItem.name         AS recommendedItemName,
                  ri.recommendedItem.imageUrl     AS recommendedItemImageUrl,
                  SUM(CASE WHEN ri.interactionType = 'VIEWED'   THEN 1 ELSE 0 END) AS views,
                  SUM(CASE WHEN ri.interactionType = 'ACCEPTED' THEN 1 ELSE 0 END) AS acceptances,
                  SUM(CASE WHEN ri.interactionType = 'REJECTED' THEN 1 ELSE 0 END) AS rejections
           FROM   RecommendationInteraction ri
           WHERE  ri.restaurantId = :restaurantId
           GROUP BY ri.sourceItem.id,       ri.sourceItem.name,
                    ri.recommendedItem.id,  ri.recommendedItem.name,
                    ri.recommendedItem.imageUrl
           ORDER BY views DESC
           """)
    List<PairingStatProjection> findPairingStats(@Param("restaurantId") Long restaurantId);

    /**
     * Same as {@link #findPairingStats} but filtered to a time window.
     */
    @Query("""
           SELECT ri.sourceItem.id               AS sourceItemId,
                  ri.sourceItem.name              AS sourceItemName,
                  ri.recommendedItem.id           AS recommendedItemId,
                  ri.recommendedItem.name         AS recommendedItemName,
                  ri.recommendedItem.imageUrl     AS recommendedItemImageUrl,
                  SUM(CASE WHEN ri.interactionType = 'VIEWED'   THEN 1 ELSE 0 END) AS views,
                  SUM(CASE WHEN ri.interactionType = 'ACCEPTED' THEN 1 ELSE 0 END) AS acceptances,
                  SUM(CASE WHEN ri.interactionType = 'REJECTED' THEN 1 ELSE 0 END) AS rejections
           FROM   RecommendationInteraction ri
           WHERE  ri.restaurantId = :restaurantId
             AND  ri.createdAt BETWEEN :from AND :to
           GROUP BY ri.sourceItem.id,       ri.sourceItem.name,
                    ri.recommendedItem.id,  ri.recommendedItem.name,
                    ri.recommendedItem.imageUrl
           ORDER BY views DESC
           """)
    List<PairingStatProjection> findPairingStatsBetween(
            @Param("restaurantId") Long restaurantId,
            @Param("from")         Instant from,
            @Param("to")           Instant to);

    /**
     * Total views across all pairings for a restaurant.
     */
    @Query("SELECT COUNT(ri) FROM RecommendationInteraction ri WHERE ri.restaurantId = :restaurantId AND ri.interactionType = 'VIEWED'")
    long countTotalViews(@Param("restaurantId") Long restaurantId);

    /**
     * Total acceptances across all pairings for a restaurant.
     */
    @Query("SELECT COUNT(ri) FROM RecommendationInteraction ri WHERE ri.restaurantId = :restaurantId AND ri.interactionType = 'ACCEPTED'")
    long countTotalAcceptances(@Param("restaurantId") Long restaurantId);

    /**
     * Total rejections across all pairings for a restaurant.
     */
    @Query("SELECT COUNT(ri) FROM RecommendationInteraction ri WHERE ri.restaurantId = :restaurantId AND ri.interactionType = 'REJECTED'")
    long countTotalRejections(@Param("restaurantId") Long restaurantId);

    /**
     * Per-rule view and acceptance counts for a restaurant. Interactions without a rule are excluded.
     */
    @Query("""
           SELECT ri.ruleId AS ruleId,
                  SUM(CASE WHEN ri.interactionType = 'VIEWED'   THEN 1 ELSE 0 END) AS views,
                  SUM(CASE WHEN ri.interactionType = 'ACCEPTED' THEN 1 ELSE 0 END) AS acceptances
           FROM   RecommendationInteraction ri
           WHERE  ri.restaurantId = :restaurantId
             AND  ri.ruleId IS NOT NULL
           GROUP BY ri.ruleId
           """)
    List<RuleStatProjection> findRuleStats(@Param("restaurantId") Long restaurantId);

    // Attribute at most one purchased unit per explicit acceptance reference.
    // Do not infer attribution from proximity, mere item co-occurrence, or client prices.
    String PAID_ATTRIBUTION_SQL = """
        WITH eligible AS (
            SELECT o.id AS order_id, o.user_id, oi.id AS line_id,
                   oi.recommendation_reference AS reference,
                   ROUND(oi.taxable_amount / NULLIF(oi.quantity,0),2) AS net_amount,
                   ROW_NUMBER() OVER(PARTITION BY o.user_id, oi.recommendation_reference
                                     ORDER BY o.created_at, o.id, oi.id) AS ordinal
            FROM orders o
            JOIN order_item oi ON oi.order_id = o.id
            WHERE o.location_id = :restaurantId AND o.user_id IS NOT NULL
              AND o.status IN ('COMPLETED','DELIVERED') AND UPPER(o.payment_status) = 'PAID'
              AND o.cancelled_at IS NULL AND COALESCE(o.refund_amount,0) = 0 AND o.refund_status IS NULL
              AND oi.recommendation_reference IS NOT NULL AND oi.quantity > 0 AND oi.taxable_amount >= 0
              AND EXISTS (
                  SELECT 1 FROM rec_interaction ri
                  WHERE ri.restaurant_id = o.location_id AND ri.customer_id = o.user_id
                    AND ri.interaction_type = 'ACCEPTED'
                    AND ri.session_id = CONCAT('rec-v1:',oi.recommendation_reference)
                    AND ri.recommended_item_id = oi.item_id AND ri.source_item_id <> oi.item_id
                    AND ri.created_at <= (o.created_at AT TIME ZONE 'Asia/Kolkata')
                    AND ri.created_at >= (o.created_at AT TIME ZONE 'Asia/Kolkata') - INTERVAL '24 hours'
                    AND EXISTS (SELECT 1 FROM order_item src WHERE src.order_id = o.id AND src.item_id = ri.source_item_id)
              )
        )
        SELECT COUNT(DISTINCT order_id) AS "paidOrders", COUNT(*) AS "paidUnits",
               COALESCE(SUM(net_amount),0) AS "attributedNetRevenue"
        FROM eligible WHERE ordinal = 1
        """;

    @Query(value = PAID_ATTRIBUTION_SQL, nativeQuery = true)
    PaidAttributionProjection findPaidAttribution(@Param("restaurantId") Long restaurantId);

    interface PaidAttributionProjection {
        Long getPaidOrders();
        Long getPaidUnits();
        java.math.BigDecimal getAttributedNetRevenue();
    }

    // ── Projection ────────────────────────────────────────────────────────────

    interface RuleStatProjection {
        Long getRuleId();
        Long getViews();
        Long getAcceptances();
    }

    /**
     * Lightweight read-only projection for per-pairing aggregate data.
     *
     * <p>[FUTURE: Recommendation Scoring / AI Suggestions]
     * Add {@code getResolvedBy()} and {@code getPairingRole()} here when
     * source-level and role-level breakdowns are needed for ML model training.
     */
    interface PairingStatProjection {
        Long   getSourceItemId();
        String getSourceItemName();
        Long   getRecommendedItemId();
        String getRecommendedItemName();
        String getRecommendedItemImageUrl();
        Long   getViews();
        Long   getAcceptances();
        Long   getRejections();
    }
}

