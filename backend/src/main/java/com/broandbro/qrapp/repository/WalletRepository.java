package com.broandbro.qrapp.repository;

import com.broandbro.qrapp.entity.Wallet;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.Optional;

/**
 * Balances only change through {@link #credit} and {@link #debit}: one database statement each, so two payments at
 * the same moment can never both spend the same money or overwrite each other.
 */
@Repository
public interface WalletRepository extends JpaRepository<Wallet, Long> {
    Optional<Wallet> findByUserId(Long userId);

    @Query("SELECT w.id FROM Wallet w WHERE w.user.id = :userId")
    Optional<Long> findIdByUserId(@Param("userId") Long userId);

    @Modifying
    @Query(value = "INSERT INTO wallets (user_id, balance) VALUES (:userId, 0) ON CONFLICT (user_id) DO NOTHING", nativeQuery = true)
    void createIfMissing(@Param("userId") Long userId);

    /** Read from the database, never from an entity loaded earlier in the request. */
    @Query("SELECT w.balance FROM Wallet w WHERE w.id = :id")
    BigDecimal readBalance(@Param("id") Long id);

    @Modifying
    @Query("UPDATE Wallet w SET w.balance = w.balance + :amount WHERE w.id = :id")
    int credit(@Param("id") Long id, @Param("amount") BigDecimal amount);

    /** 0 when the balance is too low; nothing changes then. */
    @Modifying
    @Query("UPDATE Wallet w SET w.balance = w.balance - :amount WHERE w.id = :id AND w.balance >= :amount")
    int debit(@Param("id") Long id, @Param("amount") BigDecimal amount);
}
