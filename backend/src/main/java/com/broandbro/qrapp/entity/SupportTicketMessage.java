package com.broandbro.qrapp.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "support_ticket_messages")
@Getter
@Setter
public class SupportTicketMessage {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ticket_id", nullable = false)
    private Long ticketId;

    /** CUSTOMER, STAFF or SYSTEM. */
    @Column(name = "author_type", nullable = false, length = 10)
    private String authorType;

    @Column(name = "author_name", length = 160)
    private String authorName;

    @Column(nullable = false, length = 2000)
    private String body;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
