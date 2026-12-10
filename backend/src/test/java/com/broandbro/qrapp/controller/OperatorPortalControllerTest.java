package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.OrderService;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDate;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class OperatorPortalControllerTest {
    @Test void missingMembershipCannotReadAnyOrderOrFinanceData() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        OrderService orders = mock(OrderService.class);
        Authentication auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("operator-fixture");
        when(jdbc.query(anyString(), any(RowMapper.class), eq("operator-fixture"))).thenReturn(List.of());
        var controller = new OperatorPortalController(jdbc, orders);
        var error = assertThrows(ResponseStatusException.class, () -> controller.orders(auth, 100L));
        assertEquals(403, error.getStatusCode().value());
        verifyNoInteractions(orders);
    }

    @Test void reportingPeriodsAreBounded() {
        LocalDate date=LocalDate.of(2026,12,1);
        assertDoesNotThrow(()->OperatorPortalController.validateDates(date,date.plusDays(30)));
        assertThrows(ResponseStatusException.class,()->OperatorPortalController.validateDates(date,date.minusDays(1)));
        assertThrows(ResponseStatusException.class,()->OperatorPortalController.validateDates(date,date.plusDays(93)));
    }
}
