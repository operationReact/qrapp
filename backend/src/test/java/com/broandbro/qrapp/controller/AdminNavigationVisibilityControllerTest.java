package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.repository.AppSettingRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.*;

class AdminNavigationVisibilityControllerTest {
    @Test void onlySuperAdminCanChangeVisibility() throws Exception {
        var put = AdminNavigationVisibilityController.class.getMethod("update", AdminNavigationVisibilityController.Visibility.class);
        assertEquals("hasRole('SUPER_ADMIN')", put.getAnnotation(PreAuthorize.class).value());
        var get = AdminNavigationVisibilityController.class.getMethod("get");
        assertEquals("isAuthenticated()", get.getAnnotation(PreAuthorize.class).value());
    }

    @Test void savesAndReadsBackCompactly() {
        var repo = mock(AppSettingRepository.class);
        when(repo.findById(any())).thenReturn(Optional.empty());
        var controller = new AdminNavigationVisibilityController(repo);
        var saved = controller.update(new AdminNavigationVisibilityController.Visibility(
                List.of("Finance", " Finance ", "Marketing & growth"), List.of("/admin/gst-sales", "/admin/control-center/wallet", "/admin"))).getBody();
        assertEquals(List.of("Finance", "Marketing & growth"), saved.hiddenSections());
        verify(repo).save(argThat((AppSetting s) -> s.getValue().contains("\"gst-sales\"") && !s.getValue().contains("/admin/")));

        var setting = new AppSetting();
        setting.setValue(AdminNavigationVisibilityController.write(saved));
        when(repo.findById(AdminNavigationVisibilityController.KEY)).thenReturn(Optional.of(setting));
        assertEquals(saved, controller.get());
    }

    @Test void rejectsUnsafeValues() {
        assertThrows(ResponseStatusException.class, () -> AdminNavigationVisibilityController.validate(
                new AdminNavigationVisibilityController.Visibility(List.of(), List.of("https://evil.example"))));
        assertThrows(ResponseStatusException.class, () -> AdminNavigationVisibilityController.validate(
                new AdminNavigationVisibilityController.Visibility(List.of("<script>"), List.of())));
        assertEquals(new AdminNavigationVisibilityController.Visibility(List.of(), List.of()),
                AdminNavigationVisibilityController.read("not json"));
    }
}
