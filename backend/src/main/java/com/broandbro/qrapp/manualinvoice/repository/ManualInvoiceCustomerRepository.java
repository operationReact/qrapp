package com.broandbro.qrapp.manualinvoice.repository;

import com.broandbro.qrapp.manualinvoice.entity.ManualInvoiceCustomer;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ManualInvoiceCustomerRepository extends JpaRepository<ManualInvoiceCustomer, Long> {
    List<ManualInvoiceCustomer> findByActiveTrueOrderByNameAscIdAsc();

    Optional<ManualInvoiceCustomer> findByIdAndActiveTrue(Long id);

    Optional<ManualInvoiceCustomer> findFirstByActiveTrueAndGstinIgnoreCase(String gstin);

    Optional<ManualInvoiceCustomer> findFirstByActiveTrueAndGstinIsNullAndNameIgnoreCase(String name);
}
