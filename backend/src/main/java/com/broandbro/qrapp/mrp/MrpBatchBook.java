package com.broandbro.qrapp.mrp;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Keeps purchase batches in step with the shelf. Callers hold the product_inventory row lock. */
@Component
@RequiredArgsConstructor
public class MrpBatchBook {
    private final JdbcTemplate db;

    /** Batches can't hold more than the shelf does. What is missing was damaged, expired or lost, earliest expiry first. */
    public void writeOffMissing(Long assignment, long onShelf) {
        var batches = db.queryForList("""
            SELECT id, remaining FROM mrp_purchase_batch WHERE location_product_id=? AND remaining>0
            ORDER BY expiry_date NULLS LAST, id FOR UPDATE
            """, assignment);
        long missing = batches.stream().mapToLong(b -> ((Number) b.get("remaining")).longValue()).sum() - Math.max(0, onShelf);
        for (var batch : batches) {
            if (missing <= 0) return;
            long take = Math.min(missing, ((Number) batch.get("remaining")).longValue());
            db.update("UPDATE mrp_purchase_batch SET remaining=remaining-?, written_off=written_off+? WHERE id=?", take, take, batch.get("id"));
            missing -= take;
        }
    }
}
