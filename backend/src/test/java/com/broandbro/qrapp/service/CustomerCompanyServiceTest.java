package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.broandbro.qrapp.entity.CustomerCompany;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.repository.CustomerCompanyRepository;
import com.broandbro.qrapp.repository.LocationCustomerCompanyRepository;
import com.broandbro.qrapp.repository.LocationRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class CustomerCompanyServiceTest {
    @Test
    void otherIsListedAfterEveryNamedCompany() {
        var locations = mock(LocationRepository.class);
        var links = mock(LocationCustomerCompanyRepository.class);
        when(locations.findById(2L)).thenReturn(Optional.of(Location.builder().id(2L).active(true).build()));
        when(links.findActiveCompaniesByLocationId(2L)).thenReturn(List.of(company("NIYE"), company("Other"), company("Zeta")));
        var service = new CustomerCompanyService(mock(CustomerCompanyRepository.class), locations, links);
        assertEquals(List.of("NIYE", "Zeta", "Other"), service.listActiveForLocation(2L).stream().map(CustomerCompany::getName).toList());
    }

    private static CustomerCompany company(String name) { return CustomerCompany.builder().name(name).active(true).build(); }
}
