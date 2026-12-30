package com.broandbro.qrapp.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.broandbro.qrapp.addon.service.AddonService;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.exception.OrderValidationException;
import com.broandbro.qrapp.repository.MenuRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class CartCheckServiceTest {
    private final MenuRepository menu = mock(MenuRepository.class);
    private final PricingService pricing = mock(PricingService.class);
    private final AddonService addons = mock(AddonService.class);
    private final CartCheckService service = new CartCheckService(menu, pricing, addons);

    private MenuItem item(long id, String price) {
        MenuItem item = new MenuItem();
        item.setId(id);
        item.setName("Healthy Oat Meal");
        when(menu.findByIdAndLocationId(id, 2L)).thenReturn(Optional.of(item));
        when(pricing.getCurrentSellingPrice(id)).thenReturn(new BigDecimal(price));
        when(addons.resolveSelection(eq(2L), eq(id), any())).thenReturn(AddonService.AddonSelection.NONE);
        return item;
    }

    private static BigDecimal rupees(String value) { return new BigDecimal(value); }

    @Test
    void aCartShowingOneRupeeIsNeverChargedFifty() {
        assertThatThrownBy(() -> CartCheckService.requireAgreedTotal(rupees("1"), rupees("50.00")))
                .isInstanceOf(OrderValidationException.class).hasFieldOrPropertyWithValue("errorCode", "PRICE_CHANGED")
                .hasMessageContaining("₹50, not ₹1.").hasMessageContaining("Nothing was charged");
        assertThatThrownBy(() -> CartCheckService.requireAgreedTotal(rupees("99"), rupees("99.50"))).hasMessageContaining("₹99.50, not ₹99.");
    }

    @Test
    void theSameTotalALowerOneAndPaiseOfRoundingAreFine() {
        CartCheckService.requireAgreedTotal(rupees("50"), rupees("50.00"));
        CartCheckService.requireAgreedTotal(rupees("50"), rupees("50.05"));
        CartCheckService.requireAgreedTotal(rupees("50"), rupees("45.00"));
        CartCheckService.requireAgreedTotal(null, rupees("50.00")); // An older app.
    }

    @Test
    void aDishTakenOffTheMenuCannotBeOrdered() {
        MenuItem item = item(38, "50");
        CartCheckService.requireOnSale(item);
        item.setIsHidden(true);
        assertThatThrownBy(() -> CartCheckService.requireOnSale(item)).hasFieldOrPropertyWithValue("errorCode", "ITEM_UNAVAILABLE");
        item.setIsHidden(false);
        item.setIsDeleted(true);
        assertThatThrownBy(() -> CartCheckService.requireOnSale(item)).hasMessageContaining("Healthy Oat Meal");
        item.setIsDeleted(false);
        item.setAvailable(false);
        assertThatThrownBy(() -> CartCheckService.requireOnSale(item)).isInstanceOf(OrderValidationException.class);
    }

    @Test
    void aSavedCartGetsTodaysPricesInTheSameOrder() {
        item(1, "50");
        item(2, "80").setIsDeleted(true);
        item(3, "60");
        when(addons.resolveSelection(2L, 3L, List.of(9L))).thenReturn(new AddonService.AddonSelection(List.of(), rupees("15")));
        item(4, "70");
        when(addons.resolveSelection(2L, 4L, List.of(8L))).thenThrow(new IllegalArgumentException("gone"));
        var checked = service.check(new CartCheckService.Request(2L, List.of(new CartCheckService.Line(1L, List.of()), new CartCheckService.Line(2L, null),
                new CartCheckService.Line(3L, List.of(9L)), new CartCheckService.Line(4L, List.of(8L)), new CartCheckService.Line(5L, null))));
        assertThat(checked).containsExactly(new CartCheckService.Checked(1L, true, rupees("50")), new CartCheckService.Checked(2L, false, null),
                new CartCheckService.Checked(3L, true, rupees("75")), new CartCheckService.Checked(4L, false, null), new CartCheckService.Checked(5L, false, null));
    }
}
