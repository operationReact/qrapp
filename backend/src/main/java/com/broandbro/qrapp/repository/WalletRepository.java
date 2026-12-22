package com.broandbro.qrapp.repository;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.Wallet;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface WalletRepository extends JpaRepository<Wallet, Long> {
    Optional<Wallet> findByUser(User user);
    Optional<Wallet> findByUserId(Long userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT w FROM Wallet w WHERE w.id = (SELECT t.wallet.id FROM WalletTransaction t WHERE t.providerOrderId = :ref)")
    Optional<Wallet> findByTopUpReferenceForUpdate(@Param("ref") String providerOrderId);
}

