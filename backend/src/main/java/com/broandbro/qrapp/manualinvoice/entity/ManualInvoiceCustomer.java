package com.broandbro.qrapp.manualinvoice.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;

/** A customer saved once and reused on manual invoices. Invoices copy these details; they never reference them. */
@Entity
@Table(name = "manual_invoice_customer")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ManualInvoiceCustomer {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(length = 40)
    private String phone;

    @Column(length = 254)
    private String email;

    @Column(length = 15)
    private String gstin;

    @Column(columnDefinition = "TEXT")
    private String address;

    @Column(name = "place_of_supply", length = 120)
    private String placeOfSupply;

    @Column(name = "place_of_supply_state_code", length = 2)
    private String placeOfSupplyStateCode;

    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private boolean active = true;

    @Version
    @Column(nullable = false)
    private Long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "created_by", length = 120)
    private String createdBy;

    @Column(name = "updated_by", length = 120)
    private String updatedBy;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
