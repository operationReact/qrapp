package com.broandbro.qrapp.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

/** A customer complaint or support request; the conversation lives in {@link SupportTicketMessage}. */
@Entity
@Table(name = "support_tickets")
@Getter
@Setter
public class SupportTicket {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ticket_type", nullable = false, length = 20)
    private String ticketType;

    @Column(nullable = false, length = 40)
    private String category;

    @Column(nullable = false, length = 140)
    private String subject;

    @Column(nullable = false, length = 30)
    private String status;

    @Column(nullable = false, length = 10)
    private String priority;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "customer_name", length = 160)
    private String customerName;

    @Column(name = "customer_phone", length = 40)
    private String customerPhone;

    @Column(name = "location_id")
    private Long locationId;

    @Column(name = "order_id")
    private Long orderId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    @Column(name = "last_staff_message_at")
    private LocalDateTime lastStaffMessageAt;

    @Column(name = "customer_seen_at")
    private LocalDateTime customerSeenAt;

    @Column(name = "last_customer_message_at")
    private LocalDateTime lastCustomerMessageAt;

    @Column(name = "staff_seen_at")
    private LocalDateTime staffSeenAt;
}
