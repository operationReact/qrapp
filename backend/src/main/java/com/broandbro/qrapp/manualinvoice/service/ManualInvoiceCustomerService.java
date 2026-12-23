package com.broandbro.qrapp.manualinvoice.service;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.manualinvoice.dto.ManualInvoiceDtos.SaveCustomerRequest;
import com.broandbro.qrapp.manualinvoice.entity.ManualInvoiceCustomer;
import com.broandbro.qrapp.manualinvoice.exception.ManualInvoiceException;
import com.broandbro.qrapp.manualinvoice.repository.ManualInvoiceCustomerRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class ManualInvoiceCustomerService {
    private final ManualInvoiceCustomerRepository repository;

    @Transactional(readOnly = true)
    public List<ManualInvoiceCustomer> list() {
        return repository.findByActiveTrueOrderByNameAscIdAsc();
    }

    @Transactional
    public ManualInvoiceCustomer create(SaveCustomerRequest request, User actor) {
        ManualInvoiceCustomer customer = new ManualInvoiceCustomer();
        customer.setCreatedBy(ManualInvoiceService.actorName(actor));
        return apply(customer, request);
    }

    @Transactional
    public ManualInvoiceCustomer update(Long id, SaveCustomerRequest request, User actor) {
        ManualInvoiceCustomer customer = require(id);
        customer.setUpdatedBy(ManualInvoiceService.actorName(actor));
        return apply(customer, request);
    }

    /** Hides the customer from the list. Invoices already raised keep their own copy of the details. */
    @Transactional
    public void remove(Long id, User actor) {
        ManualInvoiceCustomer customer = require(id);
        customer.setActive(false);
        customer.setUpdatedBy(ManualInvoiceService.actorName(actor));
        repository.save(customer);
    }

    private ManualInvoiceCustomer apply(ManualInvoiceCustomer customer, SaveCustomerRequest request) {
        String name = request.name().trim();
        String gstin = ManualInvoiceService.trimToNull(request.gstin());
        if (gstin != null) gstin = gstin.toUpperCase(Locale.ROOT);

        Optional<ManualInvoiceCustomer> existing = gstin == null
                ? repository.findFirstByActiveTrueAndGstinIsNullAndNameIgnoreCase(name)
                : repository.findFirstByActiveTrueAndGstinIgnoreCase(gstin);
        if (existing.isPresent() && !existing.get().getId().equals(customer.getId())) {
            throw ManualInvoiceException.conflict("customer_already_saved");
        }

        String stateCode = ManualInvoiceService.normalizeStateCode(request.placeOfSupplyStateCode());
        customer.setName(name);
        customer.setPhone(ManualInvoiceService.trimToNull(request.phone()));
        customer.setEmail(ManualInvoiceService.trimToNull(request.email()));
        customer.setGstin(gstin);
        customer.setAddress(ManualInvoiceService.singleLine(request.address()));
        customer.setPlaceOfSupply(ManualInvoiceService.trimToNull(request.placeOfSupply()));
        // A GSTIN starts with its state code, so it is a safe default when no state was chosen.
        customer.setPlaceOfSupplyStateCode(stateCode == null && gstin != null ? gstin.substring(0, 2) : stateCode);
        return repository.save(customer);
    }

    private ManualInvoiceCustomer require(Long id) {
        return repository.findByIdAndActiveTrue(id)
                .orElseThrow(() -> ManualInvoiceException.notFound("customer_not_found"));
    }
}
