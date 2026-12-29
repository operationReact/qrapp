package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.analytics.repository.MenuItemAnalyticsRepository;
import com.broandbro.qrapp.entity.*;
import com.broandbro.qrapp.repository.*;
import com.broandbro.qrapp.service.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.mock.web.MockMultipartHttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class MenuItemUpdateRegressionTest {
    @TempDir Path uploads;
    MenuRepository repo = mock(MenuRepository.class);
    PricingService pricing = mock(PricingService.class);
    LocationRepository locations = mock(LocationRepository.class);
    UserService users = mock(UserService.class);
    Authentication auth = mock(Authentication.class);
    MenuItem item = new MenuItem();
    DishPriceRequests requests = mock(DishPriceRequests.class);
    User user = new User();
    MenuController controller;

    @BeforeEach void setup() {
        Location location = new Location();
        location.setActive(true);
        when(locations.findById(1L)).thenReturn(Optional.of(location));
        when(auth.getName()).thenReturn("test-admin");
        when(users.findByPhone("test-admin")).thenReturn(Optional.of(user));
        user.setRole(UserRole.SUPER_ADMIN);
        item.setId(7L);
        item.setName("Original");
        item.setAvailable(false);
        when(repo.findByIdAndLocationId(7L, 1L)).thenReturn(Optional.of(item));
        when(repo.save(any(MenuItem.class))).thenAnswer(invocation -> invocation.getArgument(0));
        controller = new MenuController(repo, mock(CategoryRepository.class), mock(TagRepository.class),
                mock(InventoryService.class), pricing, mock(ApplicationEventPublisher.class),
                mock(MenuItemAnalyticsRepository.class), locations, mock(LocationAccessService.class), users);
        ReflectionTestUtils.setField(controller, "uploadDir", uploads.toString());
        ReflectionTestUtils.setField(controller, "priceRequests", requests);
    }

    @Test void anAdminsNumbersAreSentForAPriceAndNothingTheySendSetsOne() {
        user.setRole(UserRole.ADMIN);
        item.setAvailable(true);
        item.setEstimatedCost(new BigDecimal("20"));
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"name\":\"Dosa\",\"price\":999,\"estimatedCost\":25,\"targetProfitPercent\":60}"), null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getName()).isEqualTo("Dosa");
        assertThat(item.getEstimatedCost()).isEqualByComparingTo("20");
        assertThat(item.getTargetProfitPercent()).isNull();
        verify(requests).ask(eq(1L), eq(7L), eq("Dosa"), isNull(), same("25"), same("60"), eq(false), eq("test-admin"));
        MockMultipartHttpServletRequest request = new MockMultipartHttpServletRequest();
        request.setContentType("multipart/form-data");
        request.addParameter("price", "999");
        request.addParameter("description", "Crisp");
        assertThat(controller.updateMenuItemFlexible(7L, request, null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        verify(pricing, never()).setSellingPrice(any());
        verifyNoMoreInteractions(requests);
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"estimatedCost\":0}"), null, 1L, auth).getStatusCode().value()).isEqualTo(400);
    }

    @Test void anAdminCannotShowADishThatHasNoPrice() {
        user.setRole(UserRole.ADMIN);
        item.setEstimatedCost(new BigDecimal("20"));
        when(pricing.getCurrentSellingPrices(java.util.List.of(7L))).thenReturn(java.util.Map.of());
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"available\":true}"), null, 1L, auth).getStatusCode().value()).isEqualTo(409);
        // With its numbers, it is shown as soon as it has its price.
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"available\":true,\"estimatedCost\":20,\"targetProfitPercent\":50}"), null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getAvailable()).isFalse();
        verify(requests).ask(eq(1L), eq(7L), eq("Original"), isNull(), same("20"), same("50"), eq(true), eq("test-admin"));
        when(pricing.getCurrentSellingPrices(java.util.List.of(7L))).thenReturn(java.util.Map.of(7L, new BigDecimal("40")));
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"available\":true}"), null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getAvailable()).isTrue();
    }

    @Test void multipartSavesImageCostAndAvailabilityTogether() {
        MockMultipartHttpServletRequest request = new MockMultipartHttpServletRequest();
        request.setContentType("multipart/form-data");
        request.addParameter("name", "Updated");
        request.addParameter("price", "49.50");
        request.addParameter("estimatedCost", "20.25");
        request.addParameter("available", "true");
        request.addParameter("recommended", "true");
        request.addParameter("isVeg", "true");
        request.addFile(new MockMultipartFile("image", "dosa.png", "image/png", new byte[]{1, 2, 3}));
        assertThat(controller.updateMenuItemFlexible(7L, request, null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getName()).isEqualTo("Updated");
        assertThat(item.getEstimatedCost()).isEqualByComparingTo("20.25");
        assertThat(item.getAvailable()).isTrue();
        assertThat(item.getIsVeg()).isTrue();
        assertThat(item.isRecommended()).isTrue();
        assertThat(item.getImageUrl()).startsWith("/uploads/");
        verify(pricing).setSellingPrice(any());
    }

    @Test void multipartCanDeactivateAndClearCost() {
        item.setAvailable(true);
        item.setEstimatedCost(new BigDecimal("20"));
        MockMultipartHttpServletRequest request = new MockMultipartHttpServletRequest();
        request.setContentType("multipart/form-data");
        request.addParameter("available", "false");
        request.addParameter("estimatedCost", "");
        assertThat(controller.updateMenuItemFlexible(7L, request, null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getAvailable()).isFalse();
        assertThat(item.getEstimatedCost()).isNull();
    }

    @Test void rejectedMultipartActivationDoesNotMutateOrWrite() {
        MockMultipartHttpServletRequest request = new MockMultipartHttpServletRequest();
        request.setContentType("multipart/form-data");
        request.addParameter("name", "Must not save");
        request.addParameter("price", "49");
        request.addParameter("available", "true");
        assertThat(controller.updateMenuItemFlexible(7L, request, null, 1L, auth).getStatusCode().value()).isEqualTo(422);
        assertThat(item.getName()).isEqualTo("Original");
        assertThat(item.getAvailable()).isFalse();
        verify(repo, never()).save(any());
        verifyNoInteractions(pricing);
    }

    @Test void rejectedJsonActivationDoesNotMutateOrWrite() {
        MockHttpServletRequest request = json("{\"name\":\"Must not save\",\"price\":49,\"available\":true,\"imageUrl\":\"new.png\"}");
        assertThat(controller.updateMenuItemFlexible(7L, request, null, 1L, auth).getStatusCode().value()).isEqualTo(422);
        assertThat(item.getName()).isEqualTo("Original");
        assertThat(item.getImageUrl()).isNull();
        verify(repo, never()).save(any());
        verifyNoInteractions(pricing);
    }

    @Test void invalidNegativeCostIsRejectedBeforeWriting() {
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"estimatedCost\":-1}"), null, 1L, auth).getStatusCode().value()).isEqualTo(400);
        verify(repo, never()).save(any());
    }

    @Test void jsonCostAndAvailabilityUpdateTogether() {
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"estimatedCost\":0,\"available\":true}"), null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getEstimatedCost()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(item.getAvailable()).isTrue();
    }

    @Test void profitPercentageSavesClearsAndIsKeptWhenNotSent() {
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"targetProfitPercent\":50}"), null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getTargetProfitPercent()).isEqualByComparingTo("50");
        controller.updateMenuItemFlexible(7L, json("{\"name\":\"Dosa\"}"), null, 1L, auth);
        assertThat(item.getTargetProfitPercent()).isEqualByComparingTo("50");
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"targetProfitPercent\":1001}"), null, 1L, auth).getStatusCode().value()).isEqualTo(400);
        MockMultipartHttpServletRequest request = new MockMultipartHttpServletRequest();
        request.setContentType("multipart/form-data");
        request.addParameter("targetProfitPercent", "");
        controller.updateMenuItemFlexible(7L, request, null, 1L, auth);
        assertThat(item.getTargetProfitPercent()).isNull();
    }

    @Test void orderingModePersistsAndRetainsOtherFields() {
        assertThat(controller.updateMenuItemFlexible(7L, json("{\"orderingAvailability\":\"BOTH\"}"), null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getOrderingAvailability()).isEqualTo(com.broandbro.qrapp.enums.OrderingAvailability.BOTH);
        assertThat(item.getName()).isEqualTo("Original");
        MockMultipartHttpServletRequest request = new MockMultipartHttpServletRequest();
        request.setContentType("multipart/form-data");
        request.addParameter("orderingAvailability", "PREORDER_ONLY");
        assertThat(controller.updateMenuItemFlexible(7L, request, null, 1L, auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getOrderingAvailability().allowsRegularOrder()).isFalse();
    }

    @Test void bulkModeRespectsLocationAndRejectsRetailWithoutPartialChanges() {
        var mode = com.broandbro.qrapp.enums.OrderingAvailability.BOTH;
        when(repo.findByIdInAndLocationId(java.util.List.of(7L, 8L), 1L)).thenReturn(java.util.List.of(item));
        assertThat(controller.updateOrderingAvailability(1L, new MenuController.OrderingAvailabilityUpdate(java.util.List.of(7L,8L),mode), auth).getStatusCode().value()).isEqualTo(400);
        assertThat(item.getOrderingAvailability()).isEqualTo(com.broandbro.qrapp.enums.OrderingAvailability.REGULAR_ONLY);
        when(repo.findByIdInAndLocationId(java.util.List.of(7L), 1L)).thenReturn(java.util.List.of(item));
        item.setProductType(com.broandbro.qrapp.enums.ProductType.RETAIL_PRODUCT);
        assertThat(controller.updateOrderingAvailability(1L,new MenuController.OrderingAvailabilityUpdate(java.util.List.of(7L),mode),auth).getStatusCode().value()).isEqualTo(400);
        item.setProductType(com.broandbro.qrapp.enums.ProductType.PREPARED_FOOD);
        assertThat(controller.updateOrderingAvailability(1L,new MenuController.OrderingAvailabilityUpdate(java.util.List.of(7L),mode),auth).getStatusCode().value()).isEqualTo(200);
        assertThat(item.getOrderingAvailability()).isEqualTo(mode);
    }

    private static BigDecimal same(String value) { return argThat(actual -> actual != null && actual.compareTo(new BigDecimal(value)) == 0); }

    private MockHttpServletRequest json(String body) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setContentType("application/json");
        request.setContent(body.getBytes(StandardCharsets.UTF_8));
        return request;
    }
}
