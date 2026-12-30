package com.broandbro.qrapp.service;

import com.broandbro.qrapp.addon.service.AddonService;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.exception.OrderValidationException;
import com.broandbro.qrapp.repository.MenuRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Keeps the amount a customer sees and the amount they are charged the same. A cart lives on the phone, sometimes for
 * weeks, while prices change and dishes leave the menu.
 */
@Service
@RequiredArgsConstructor
public class CartCheckService {
    /** Rounding of discounts and tax can differ by a few paise; anything more is a different price. */
    private static final BigDecimal ROUNDING = new BigDecimal("0.05");

    private final MenuRepository menu;
    private final PricingService pricing;
    private final AddonService addons;

    public record Line(@NotNull Long itemId, List<Long> optionIds) {}
    public record Request(@NotNull Long locationId, @NotEmpty @Size(max = 200) List<@Valid @NotNull Line> items) {}
    /** Today's price of one unit with its add-ons; null when it can't be ordered here any more. */
    public record Checked(Long itemId, boolean available, BigDecimal unitPrice) {}

    /** One answer per line, in the same order. Not transactional: an add-on that is gone must not fail the other lines. */
    public List<Checked> check(Request request) {
        return request.items().stream().map(line -> check(request.locationId(), line)).toList();
    }

    private Checked check(Long locationId, Line line) {
        Checked gone = new Checked(line.itemId(), false, null);
        MenuItem item = menu.findByIdAndLocationId(line.itemId(), locationId).orElse(null);
        if (item == null || !onSale(item)) return gone;
        BigDecimal price = pricing.getCurrentSellingPrice(line.itemId());
        if (price == null || price.signum() <= 0) return gone;
        try {
            return new Checked(line.itemId(), true, price.add(addons.resolveSelection(locationId, line.itemId(), line.optionIds()).unitDelta()));
        } catch (IllegalArgumentException optionGone) {
            return gone;
        }
    }

    static boolean onSale(MenuItem item) {
        return !Boolean.TRUE.equals(item.getIsDeleted()) && !Boolean.TRUE.equals(item.getIsHidden()) && !Boolean.FALSE.equals(item.getAvailable());
    }

    static void requireOnSale(MenuItem item) {
        if (!onSale(item)) throw new OrderValidationException("ITEM_UNAVAILABLE",
                item.getName() + " isn't on the menu any more. Nothing was charged. Remove it from your cart to continue.");
    }

    /** Refuses to charge more than the customer was shown. Older apps don't send what they showed. */
    static void requireAgreedTotal(BigDecimal shown, BigDecimal total) {
        if (shown == null || total.subtract(shown).compareTo(ROUNDING) <= 0) return;
        throw new OrderValidationException("PRICE_CHANGED",
                "The total is now ₹" + rupees(total) + ", not ₹" + rupees(shown) + ". Nothing was charged. Check the new total and place your order again.");
    }

    private static String rupees(BigDecimal amount) {
        BigDecimal value = amount.setScale(2, RoundingMode.HALF_UP);
        return value.stripTrailingZeros().scale() <= 0 ? value.toBigInteger().toString() : value.toPlainString();
    }
}
