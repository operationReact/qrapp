package com.broandbro.qrapp.controller;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PartnerDemoAdminControllerTest {
    private static final String CODE = "URBANWRK-E69AB3F33DDF4762B940";
    private static final String PARTNER = "SELECT EXISTS(SELECT 1 FROM public.partner WHERE id=? AND partner_code=?)";
    private static final String RELATION = "SELECT CAST(to_regclass('urbanwrk_demo.demo_metadata') AS text)";
    private static final String METADATA = """
            SELECT enabled FROM urbanwrk_demo.demo_metadata
            WHERE dataset_key=? AND partner_id=? AND partner_code=? AND location_id=900001
            """;

    @Test
    void rejectsDifferentPartnerBeforeTouchingDemoSchema() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject(PARTNER, Boolean.class, 2L, CODE)).thenReturn(false);
        PartnerDemoAdminController controller = new PartnerDemoAdminController(jdbc, true);
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> controller.toggle(2L, new PartnerDemoAdminController.ToggleRequest(true))).getStatusCode().value());
        verify(jdbc).queryForObject(PARTNER, Boolean.class, 2L, CODE);
        verifyNoMoreInteractions(jdbc);
    }

    @Test
    void missingDatasetDoesNotBecomeEnabled() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject(PARTNER, Boolean.class, 1L, CODE)).thenReturn(true);
        when(jdbc.queryForObject(RELATION,String.class)).thenReturn(null);
        PartnerDemoAdminController controller = new PartnerDemoAdminController(jdbc,true);
        assertFalse(controller.status(1L).provisioned());
        assertEquals(409,assertThrows(ResponseStatusException.class,
                () -> controller.toggle(1L,new PartnerDemoAdminController.ToggleRequest(true))).getStatusCode().value());
    }

    @Test
    void enabledDatasetCannotBeDeleted() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject(PARTNER, Boolean.class, 1L, CODE)).thenReturn(true);
        when(jdbc.queryForObject(RELATION,String.class)).thenReturn("urbanwrk_demo.demo_metadata");
        when(jdbc.queryForList(METADATA, Boolean.class,"urbanwrk-hightech-v1",1L,CODE)).thenReturn(List.of(true));
        PartnerDemoAdminController controller = new PartnerDemoAdminController(jdbc,true);
        assertEquals(409,assertThrows(ResponseStatusException.class,
                () -> controller.remove(1L,"Hightech City")).getStatusCode().value());
        verify(jdbc,never()).execute(startsWith("DROP"));
    }
}
