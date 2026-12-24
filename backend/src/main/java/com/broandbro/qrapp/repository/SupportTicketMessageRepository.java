package com.broandbro.qrapp.repository;

import com.broandbro.qrapp.entity.SupportTicketMessage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SupportTicketMessageRepository extends JpaRepository<SupportTicketMessage, Long> {
    List<SupportTicketMessage> findAllByTicketIdOrderByCreatedAtAscIdAsc(Long ticketId);
}
