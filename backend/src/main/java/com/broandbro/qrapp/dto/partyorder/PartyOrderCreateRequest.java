package com.broandbro.qrapp.dto.partyorder;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record PartyOrderCreateRequest(

        @NotNull(message = "Event date and time is required")
        @Future(message = "Event date must be in the future")
        LocalDateTime eventDateTime,

        @NotNull(message = "Number of people is required")
        @Min(value = 10, message = "Minimum 10 people required for a party order")
        Integer numberOfPeople,

        @NotNull(message = "At least one menu item is required")
        @Size(min = 1, message = "At least one menu item is required")
        List<@NotBlank(message = "Menu item name must not be blank") String> menuItems,

        /** Optional venue / delivery location. */
        @Size(max = 255)
        String venue,

        /** Event type: Birthday, Wedding, Corporate, etc. */
        @Size(max = 50)
        String eventType,

        @Pattern(regexp = "PARTY|BULK", message = "Order type must be PARTY or BULK")
        String orderType,

        /** Special requirements, dietary notes, etc. */
        @Size(max = 2000)
        String specialNotes,

        /** Optional customer budget hint. */
        @DecimalMin(value = "0.0", inclusive = false, message = "Budget must be positive if provided")
        BigDecimal budgetAmount,

        /** A fixed party menu and extras. The server works out dishes and price from these. */
        Long menuId,
        @Size(max = 20) List<Long> extraIds,
        /** The Wall of Happiness post the customer booked from. */
        Long inspiredByPostId,
        /** The food court the customer is ordering from; without it, their own one. */
        Long locationId
) {
    public PartyOrderCreateRequest(
            LocalDateTime eventDateTime,
            Integer numberOfPeople,
            List<String> menuItems,
            String venue,
            String eventType,
            String specialNotes,
            BigDecimal budgetAmount) {
        this(eventDateTime, numberOfPeople, menuItems, venue, eventType, "PARTY", specialNotes, budgetAmount, null, null, null, null);
    }

    public PartyOrderCreateRequest withDishes(List<String> dishes) {
        return new PartyOrderCreateRequest(eventDateTime, numberOfPeople, dishes, venue, eventType, orderType, specialNotes,
                budgetAmount, menuId, extraIds, inspiredByPostId, locationId);
    }
}
