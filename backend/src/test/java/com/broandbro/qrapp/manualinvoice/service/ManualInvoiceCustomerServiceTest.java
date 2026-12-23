package com.broandbro.qrapp.manualinvoice.service;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.manualinvoice.dto.ManualInvoiceDtos.SaveCustomerRequest;
import com.broandbro.qrapp.manualinvoice.entity.ManualInvoiceCustomer;
import com.broandbro.qrapp.manualinvoice.exception.ManualInvoiceException;
import com.broandbro.qrapp.manualinvoice.repository.ManualInvoiceCustomerRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ManualInvoiceCustomerServiceTest {
    private static final String GSTIN = "36ABCDE1234F1Z5";
    private final ManualInvoiceCustomerRepository repository = mock(ManualInvoiceCustomerRepository.class);
    private final ManualInvoiceCustomerService service = new ManualInvoiceCustomerService(repository);
    private final User actor = User.builder().id(1L).name("Admin").build();

    @BeforeEach
    void setUp() {
        when(repository.save(any(ManualInvoiceCustomer.class))).thenAnswer(i -> i.getArgument(0));
    }

    private SaveCustomerRequest request(String gstin, String state) {
        return new SaveCustomerRequest("  Acme Events ", " ", null, gstin,
                "10th Floor, Tower 2, \r\n Madhapur\nHyderabad, \n", "Hyderabad", state);
    }

    @Test
    void createCleansDetailsAndTakesStateFromGstin() {
        ManualInvoiceCustomer saved = service.create(request(GSTIN.toLowerCase(), null), actor);

        assertEquals("Acme Events", saved.getName());
        assertNull(saved.getPhone());
        assertEquals(GSTIN, saved.getGstin());
        assertEquals("36", saved.getPlaceOfSupplyStateCode());
        assertEquals("10th Floor, Tower 2, Madhapur, Hyderabad", saved.getAddress());
        assertEquals("Admin", saved.getCreatedBy());
        assertTrue(saved.isActive());
    }

    @Test
    void chosenStateWinsOverGstinState() {
        assertEquals("29", service.create(request(GSTIN, "29"), actor).getPlaceOfSupplyStateCode());
    }

    @Test
    void sameGstinCannotBeSavedTwiceButCanBeEdited() {
        ManualInvoiceCustomer existing = ManualInvoiceCustomer.builder().id(7L).name("Acme").gstin(GSTIN).build();
        when(repository.findFirstByActiveTrueAndGstinIgnoreCase(GSTIN)).thenReturn(Optional.of(existing));
        when(repository.findByIdAndActiveTrue(7L)).thenReturn(Optional.of(existing));

        ManualInvoiceException error = assertThrows(ManualInvoiceException.class,
                () -> service.create(request(GSTIN, null), actor));
        assertEquals("customer_already_saved", error.getCode());
        assertEquals("Acme Events", service.update(7L, request(GSTIN, null), actor).getName());
    }

    @Test
    void removeHidesTheCustomerInsteadOfDeleting() {
        ManualInvoiceCustomer existing = ManualInvoiceCustomer.builder().id(7L).name("Acme").build();
        when(repository.findByIdAndActiveTrue(7L)).thenReturn(Optional.of(existing));

        service.remove(7L, actor);

        assertFalse(existing.isActive());
        verify(repository, never()).delete(any());
    }
}
