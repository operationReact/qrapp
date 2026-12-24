package com.broandbro.qrapp.repository;

import com.broandbro.qrapp.dto.WalletTransactionSummaryDto;
import com.broandbro.qrapp.entity.WalletTransaction;
import com.broandbro.qrapp.enums.TransactionStatus;
import com.broandbro.qrapp.enums.TransactionType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;

@Repository
public interface WalletTransactionRepository extends JpaRepository<WalletTransaction, Long> {

    /** A top-up as it is in the database now, not as an entity loaded earlier in the request. */
    interface TopUp {
        Long getWalletId();
        Long getUserId();
        BigDecimal getAmount();
        TransactionStatus getStatus();
    }

    @Query("""
            SELECT tx.wallet.id AS walletId, tx.wallet.user.id AS userId, tx.amount AS amount, tx.status AS status
            FROM WalletTransaction tx
            WHERE tx.providerOrderId = :providerOrderId AND tx.type = com.broandbro.qrapp.enums.TransactionType.CREDIT
            """)
    Optional<TopUp> findTopUp(@Param("providerOrderId") String providerOrderId);

    /** 1 for the single caller that may credit this top-up, 0 for everyone after. A closed top-up can still be paid. */
    @Modifying
    @Query("""
            UPDATE WalletTransaction tx
            SET tx.status = com.broandbro.qrapp.enums.TransactionStatus.SUCCESS,
                tx.referenceId = :referenceId, tx.description = 'Money added to wallet'
            WHERE tx.providerOrderId = :providerOrderId
              AND tx.type = com.broandbro.qrapp.enums.TransactionType.CREDIT
              AND tx.status <> com.broandbro.qrapp.enums.TransactionStatus.SUCCESS
            """)
    int claimTopUp(@Param("providerOrderId") String providerOrderId, @Param("referenceId") String referenceId);

    @Modifying
    @Query("UPDATE WalletTransaction tx SET tx.balanceAfter = :balance WHERE tx.providerOrderId = :providerOrderId")
    void recordTopUpBalance(@Param("providerOrderId") String providerOrderId, @Param("balance") BigDecimal balance);

    @Modifying
    @Query("""
            UPDATE WalletTransaction tx
            SET tx.status = com.broandbro.qrapp.enums.TransactionStatus.FAILED, tx.description = :description
            WHERE tx.providerOrderId = :providerOrderId
              AND tx.status = com.broandbro.qrapp.enums.TransactionStatus.PENDING
            """)
    int closeTopUp(@Param("providerOrderId") String providerOrderId, @Param("description") String description);

    /** {@code kind}: ALL, ADDED, SPENT or REFUND. */
    @Query(value = """
            SELECT new com.broandbro.qrapp.dto.WalletTransactionSummaryDto(
                tx.id, tx.amount, tx.type, tx.status, tx.referenceId, tx.providerOrderId, tx.orderId,
                tx.description, tx.balanceAfter, tx.createdAt, o.orderNumber, l.name
            )
            FROM WalletTransaction tx
            LEFT JOIN Order o ON o.id = tx.orderId
            LEFT JOIN o.location l
            WHERE tx.wallet.id = :walletId
              AND (:kind = 'ALL'
                OR (:kind = 'SPENT' AND tx.type = com.broandbro.qrapp.enums.TransactionType.DEBIT)
                OR (:kind = 'ADDED' AND tx.type = com.broandbro.qrapp.enums.TransactionType.CREDIT AND tx.orderId IS NULL)
                OR (:kind = 'REFUND' AND tx.type = com.broandbro.qrapp.enums.TransactionType.CREDIT AND tx.orderId IS NOT NULL))
            ORDER BY tx.createdAt DESC, tx.id DESC
            """,
            countQuery = """
            SELECT COUNT(tx) FROM WalletTransaction tx
            WHERE tx.wallet.id = :walletId
              AND (:kind = 'ALL'
                OR (:kind = 'SPENT' AND tx.type = com.broandbro.qrapp.enums.TransactionType.DEBIT)
                OR (:kind = 'ADDED' AND tx.type = com.broandbro.qrapp.enums.TransactionType.CREDIT AND tx.orderId IS NULL)
                OR (:kind = 'REFUND' AND tx.type = com.broandbro.qrapp.enums.TransactionType.CREDIT AND tx.orderId IS NOT NULL))
            """)
    Page<WalletTransactionSummaryDto> findSummaries(@Param("walletId") Long walletId, @Param("kind") String kind, Pageable pageable);

    @Query("""
            SELECT COALESCE(SUM(tx.amount), 0)
            FROM WalletTransaction tx
            WHERE tx.wallet.id = :walletId AND tx.type = :type AND tx.status = :status
            """)
    BigDecimal sumAmountByWalletIdAndTypeAndStatus(@Param("walletId") Long walletId,
                                                   @Param("type") TransactionType type,
                                                   @Param("status") TransactionStatus status);

    @Query("""
            SELECT COALESCE(SUM(tx.amount), 0)
            FROM WalletTransaction tx
            WHERE tx.wallet.id = :walletId AND tx.orderId IS NOT NULL
              AND tx.type = com.broandbro.qrapp.enums.TransactionType.CREDIT
              AND tx.status = com.broandbro.qrapp.enums.TransactionStatus.SUCCESS
            """)
    BigDecimal sumRefunds(@Param("walletId") Long walletId);

    long countByWallet_IdAndTypeAndStatus(Long walletId, TransactionType type, TransactionStatus status);

    @Query("SELECT COALESCE(SUM(tx.amount), 0) FROM WalletTransaction tx WHERE tx.wallet.id = :walletId AND tx.status = :status")
    BigDecimal sumAmountByWalletIdAndStatus(@Param("walletId") Long walletId, @Param("status") TransactionStatus status);

    @Query("SELECT MAX(tx.createdAt) FROM WalletTransaction tx WHERE tx.wallet.id = :walletId")
    Instant findLatestCreatedAtByWalletId(@Param("walletId") Long walletId);
}
