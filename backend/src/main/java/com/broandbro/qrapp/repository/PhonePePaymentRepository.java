package com.broandbro.qrapp.repository;

import com.broandbro.qrapp.entity.PhonePePayment;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface PhonePePaymentRepository extends JpaRepository<PhonePePayment, Long> {
    Optional<PhonePePayment> findByMerchantOrderId(String merchantOrderId);

    /** Serialises the webhook, the return page and the sweep so a payment is applied exactly once. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM PhonePePayment p WHERE p.merchantOrderId = :ref")
    Optional<PhonePePayment> findForUpdate(@Param("ref") String merchantOrderId);

    Optional<PhonePePayment> findFirstByOrderIdAndStateOrderByIdDesc(Long orderId, String state);

    List<PhonePePayment> findTop30ByStateAndNextCheckAtLessThanEqualOrderByNextCheckAtAsc(String state, LocalDateTime now);
}
