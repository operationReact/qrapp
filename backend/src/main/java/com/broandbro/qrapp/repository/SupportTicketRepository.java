package com.broandbro.qrapp.repository;

import com.broandbro.qrapp.entity.SupportTicket;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SupportTicketRepository extends JpaRepository<SupportTicket, Long>, JpaSpecificationExecutor<SupportTicket> {
    List<SupportTicket> findTop50ByUserIdOrderByUpdatedAtDesc(Long userId);

    long countByUserIdAndStatusIn(Long userId, Collection<String> statuses);

    boolean existsByOrderIdAndTicketTypeAndStatusIn(Long orderId, String ticketType, Collection<String> statuses);

    boolean existsByUserIdAndCategoryAndSubjectAndStatusIn(Long userId, String category, String subject, Collection<String> statuses);

    long countByUserIdAndCategoryAndStatusIn(Long userId, String category, Collection<String> statuses);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM SupportTicket t WHERE t.id = :id")
    Optional<SupportTicket> findByIdForUpdate(@Param("id") Long id);
}
