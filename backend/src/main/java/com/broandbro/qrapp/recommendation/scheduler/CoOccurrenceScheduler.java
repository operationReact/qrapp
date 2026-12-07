package com.broandbro.qrapp.recommendation.scheduler;

import com.broandbro.qrapp.recommendation.entity.AutoSuggestion;
import com.broandbro.qrapp.recommendation.enums.SuggestionStatus;
import com.broandbro.qrapp.recommendation.repository.AutoSuggestionRepository;
import com.broandbro.qrapp.recommendation.repository.CoOccurrenceStatRepository;
import com.broandbro.qrapp.ops.SchedulerJobIds;
import com.broandbro.qrapp.ops.SchedulerRunRecorder;
import com.broandbro.qrapp.time.BusinessTime;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

/**
 * Nightly job that:
 * <ol>
 *   <li>Queries order_item for co-purchased pairs over the last 90 days.</li>
 *   <li>Computes confidence (P(B|A)) and lift for each pair.</li>
 *   <li>Upserts into rec_co_occurrence_stat.</li>
 *   <li>Creates PENDING auto-suggestion rows for strong pairs (conf ≥ 0.25, co_count ≥ 5)
 *       with positive lift; refreshes non-rejected evidence without changing approvals.</li>
 * </ol>
 *
 * <p>Nothing goes live automatically — admin must Accept each suggestion.</p>
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class CoOccurrenceScheduler {

    private final CoOccurrenceStatRepository coOccRepo;
    private final AutoSuggestionRepository autoSuggRepo;
    private final SchedulerRunRecorder runRecorder;

    @PersistenceContext
    private EntityManager em;

    // Thresholds (could be externalised to application.yml later)
    private static final BigDecimal MIN_CONFIDENCE  = new BigDecimal("0.25");
    private static final int        MIN_CO_COUNT    = 5;
    private static final BigDecimal MIN_LIFT = new BigDecimal("1.10");
    private static final int        LOOKBACK_DAYS   = 90;

    static final String PURCHASE_PAIRS_SQL = """
        WITH eligible_orders AS (
            SELECT id, location_id
            FROM orders
            WHERE created_at >= :since AND location_id IS NOT NULL
              AND status IN ('DELIVERED','COMPLETED')
              AND UPPER(payment_status) = 'PAID'
              AND cancelled_at IS NULL
              AND COALESCE(refund_amount,0) = 0
              AND refund_status IS NULL
        ),
        items AS (
            SELECT DISTINCT o.id AS order_id, o.location_id, oi.item_id
            FROM eligible_orders o
            JOIN order_item oi ON oi.order_id = o.id
            JOIN menu_item m ON m.id = oi.item_id AND m.location_id = o.location_id
            WHERE m.is_deleted = false
        ),
        item_counts AS (
            SELECT location_id,item_id,COUNT(*) AS n
            FROM items GROUP BY location_id,item_id
        ),
        populations AS (
            SELECT location_id,COUNT(*) AS n FROM eligible_orders GROUP BY location_id
        ),
        pairs AS (
            SELECT a.location_id,a.item_id AS item_a,b.item_id AS item_b,COUNT(*) AS n
            FROM items a JOIN items b
              ON a.order_id=b.order_id AND a.location_id=b.location_id AND a.item_id<b.item_id
            GROUP BY a.location_id,a.item_id,b.item_id HAVING COUNT(*) >= :minCoCount
        )
        SELECT p.item_a,p.item_b,p.n AS co_count,ac.n AS a_count,bc.n AS b_count,pop.n AS population
        FROM pairs p
        JOIN item_counts ac ON ac.location_id=p.location_id AND ac.item_id=p.item_a
        JOIN item_counts bc ON bc.location_id=p.location_id AND bc.item_id=p.item_b
        JOIN populations pop ON pop.location_id=p.location_id
        ORDER BY p.location_id,p.item_a,p.item_b
        """;

    // ── Scheduled entry point ────────────────────────────────────────────────

    @Scheduled(cron = "${recommendation.cron.co-occurrence:0 30 1 * * *}",
               zone  = "Asia/Kolkata")
    @Transactional
    public void runNightly() {
        runRecorder.runScheduled(SchedulerJobIds.CO_OCCURRENCE, () -> {
            log.info("[CoOccurrenceScheduler] Starting nightly co-occurrence computation");
            run();
        });
    }

    // ── Core logic (also callable manually) ──────────────────────────────────

    @Transactional
    public void run() {
        LocalDate since = BusinessTime.today().minusDays(LOOKBACK_DAYS);
        long startMs = System.currentTimeMillis();
        // Prevent manual and scheduled runs from concurrently resetting evidence.
        if (!Boolean.TRUE.equals(em.createNativeQuery("SELECT pg_try_advisory_xact_lock(730046162)").getSingleResult())) {
            log.info("[CoOccurrenceScheduler] Another purchase learning run is active");
            return;
        }

        // One consistent location-scoped snapshot. Repeated lines/options count once
        // per order, not as separate purchases. Payment and fulfilment must both
        // be complete, and refunded/cancelled sales do not train this model.
        @SuppressWarnings("unchecked")
        List<Object[]> rawPairs = em.createNativeQuery(PURCHASE_PAIRS_SQL)
                .setParameter("since", java.sql.Date.valueOf(since))
                .setParameter("minCoCount", MIN_CO_COUNT)
                .getResultList();

        // Reset evidence, not review decisions. A pair that disappears from the
        // current window must not retain old confidence or purchase counts.
        coOccRepo.clearRollingEvidence();
        autoSuggRepo.clearRollingEvidence();

        int upserted = 0, suggested = 0;

        // Step 3: Upsert co-occurrence stats and seed auto-suggestions
        for (Object[] row : rawPairs) {
            Long   itemA    = toLong(row[0]);
            Long   itemB    = toLong(row[1]);
            int    coCount  = toInt(row[2]);
            int    aCount   = toInt(row[3]);
            int    bCount   = toInt(row[4]);
            long   totalOrders = toLong(row[5]);

            BigDecimal conf  = aCount > 0
                    ? BigDecimal.valueOf(coCount).divide(BigDecimal.valueOf(aCount), 4, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO;
            BigDecimal confB = bCount > 0
                    ? BigDecimal.valueOf(coCount).divide(BigDecimal.valueOf(bCount), 4, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO;

            // Lift uses a location-specific population of eligible completed sales.
            BigDecimal lift = BigDecimal.ZERO;
            if (aCount > 0 && bCount > 0 && totalOrders > 0) {
                lift = BigDecimal.valueOf(coCount).multiply(BigDecimal.valueOf(totalOrders))
                        .divide(BigDecimal.valueOf(aCount).multiply(BigDecimal.valueOf(bCount)),4,RoundingMode.HALF_UP);
            }

            // Upsert A→B
            coOccRepo.upsert(itemA, itemB, coCount, aCount, conf, lift);
            // Upsert B→A (symmetric pair)
            coOccRepo.upsert(itemB, itemA, coCount, bCount, confB, lift);
            upserted += 2;

            // Refresh existing accepted/pending evidence without changing approval.
            // New proposals require both directional confidence and positive lift.
            if (refreshOrSeed(itemA,itemB,conf,coCount,lift)) suggested++;
            if (refreshOrSeed(itemB,itemA,confB,coCount,lift)) suggested++;
        }

        long elapsed = System.currentTimeMillis() - startMs;
        log.info("[CoOccurrenceScheduler] Done. pairs={} upserted={} suggestions_seeded={} elapsed={}ms",
                rawPairs.size(), upserted, suggested, elapsed);
    }

    private boolean refreshOrSeed(Long itemAId, Long itemBId, BigDecimal confidence, int coCount, BigDecimal lift) {
        boolean strong = confidence.compareTo(MIN_CONFIDENCE) >= 0
                && lift.compareTo(MIN_LIFT) >= 0 && coCount >= MIN_CO_COUNT;
        Optional<AutoSuggestion> existing = autoSuggRepo.findByItemAIdAndItemBId(itemAId,itemBId);
        if (existing.isPresent()) {
            AutoSuggestion suggestion = existing.get();
            if (suggestion.getStatus() == SuggestionStatus.REJECTED) return false;
            suggestion.setConfidence(confidence);
            // Preserve observed counts for previously reviewed pairings.
            // Lift gates new proposals; existing approvals remain subject to
            // serving-time confidence and sample thresholds.
            suggestion.setCoCount(coCount);
            autoSuggRepo.save(suggestion);
            return false;
        }
        if (!strong) return false;
        autoSuggRepo.save(AutoSuggestion.builder()
                .itemA(em.getReference(com.broandbro.qrapp.entity.MenuItem.class,itemAId))
                .itemB(em.getReference(com.broandbro.qrapp.entity.MenuItem.class,itemBId))
                .confidence(confidence).coCount(coCount).status(SuggestionStatus.PENDING).build());
        return true;
    }

    // ── Util ──────────────────────────────────────────────────────────────────

    private static Long toLong(Object o) {
        if (o instanceof Number n) return n.longValue();
        return Long.parseLong(o.toString());
    }

    private static int toInt(Object o) {
        if (o instanceof Number n) return n.intValue();
        return Integer.parseInt(o.toString());
    }
}

