package com.broandbro.qrapp.manualinvoice.controller;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.manualinvoice.dto.ManualInvoiceDtos.CustomerResponse;
import com.broandbro.qrapp.manualinvoice.dto.ManualInvoiceDtos.SaveCustomerRequest;
import com.broandbro.qrapp.manualinvoice.exception.ManualInvoiceException;
import com.broandbro.qrapp.manualinvoice.service.ManualInvoiceCustomerService;
import com.broandbro.qrapp.service.UserService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Saved customers for manual invoices, limited to the same roles as the invoices themselves. */
@RestController
@RequestMapping("/api/admin/manual-invoices/customers")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('SUPER_ADMIN', 'ADMIN')")
public class ManualInvoiceCustomerController {
    private final ManualInvoiceCustomerService service;
    private final UserService userService;

    @GetMapping
    public List<CustomerResponse> list() {
        return service.list().stream().map(CustomerResponse::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CustomerResponse create(@Valid @RequestBody SaveCustomerRequest request, Authentication authentication) {
        return CustomerResponse.from(service.create(request, currentUser(authentication)));
    }

    @PutMapping("/{id}")
    public CustomerResponse update(@PathVariable Long id, @Valid @RequestBody SaveCustomerRequest request,
                                   Authentication authentication) {
        return CustomerResponse.from(service.update(id, request, currentUser(authentication)));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable Long id, Authentication authentication) {
        service.remove(id, currentUser(authentication));
    }

    private User currentUser(Authentication authentication) {
        if (authentication == null) {
            throw ManualInvoiceException.validation("authentication_required");
        }
        return userService.findByPhone(authentication.getName())
                .orElseThrow(() -> ManualInvoiceException.validation("authentication_required"));
    }
}
