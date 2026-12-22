package com.broandbro.qrapp.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/** One PhonePe checkout attempt for an order or a wallet top-up. */
@Entity
@Table(name = "phonepe_payments")
@Getter
@Setter
@NoArgsConstructor
public class PhonePePayment {
    public static final String PURPOSE_ORDER = "ORDER";
    public static final String PURPOSE_WALLET_TOPUP = "WALLET_TOPUP";

    public static final String STATE_PENDING = "PENDING";
    public static final String STATE_COMPLETED = "COMPLETED";
    public static final String STATE_FAILED = "FAILED";
    /** PhonePe reports a different amount than we asked for. Nothing is fulfilled; a person must look. */
    public static final String STATE_REVIEW = "REVIEW";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "merchant_order_id", nullable = false, unique = true, length = 63)
    private String merchantOrderId;

    @Column(name = "purpose", nullable = false, length = 20)
    private String purpose;

    @Column(name = "order_id")
    private Long orderId;

    @Column(name = "user_id")
    private Long userId;

    @Column(name = "amount_paise", nullable = false)
    private long amountPaise;

    @Column(name = "state", nullable = false, length = 20)
    private String state;

    @Column(name = "phonepe_order_id", length = 100)
    private String phonepeOrderId;

    @Column(name = "transaction_id", length = 100)
    private String transactionId;

    @Column(name = "payment_mode", length = 40)
    private String paymentMode;

    @Column(name = "error_code", length = 100)
    private String errorCode;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @Column(name = "last_checked_at")
    private LocalDateTime lastCheckedAt;

    @Column(name = "next_check_at")
    private LocalDateTime nextCheckAt;
}
