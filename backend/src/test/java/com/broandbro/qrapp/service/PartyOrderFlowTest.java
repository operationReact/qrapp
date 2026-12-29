package com.broandbro.qrapp.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.broandbro.qrapp.dto.partyorder.PartyOrderCreateRequest;
import com.broandbro.qrapp.dto.partyorder.PartyOrderEstimateRequest;
import com.broandbro.qrapp.dto.partyorder.PartyOrderStatusUpdateRequest;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.PartyOrder;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.enums.PartyOrderStatus;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.repository.PartyOrderMenuItemRepository;
import com.broandbro.qrapp.repository.PartyOrderRepository;
import com.broandbro.qrapp.repository.UserRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/** A party from the customer's request to the last payment, and every way it can stop. */
class PartyOrderFlowTest {
    private static final String CUSTOMER = "+911";
    private static final Optional<List<Long>> ALL = Optional.empty();
    private final PartyOrderRepository orders = mock(PartyOrderRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final LocationRepository locations = mock(LocationRepository.class);
    private final PartyOrderServiceImpl service =
            new PartyOrderServiceImpl(orders, users, mock(PartyOrderMenuItemRepository.class), locations);
    private final Location home = Location.builder().id(1L).code("A").name("Home").active(true).build();
    private PartyOrder order;

    @BeforeEach void setup() {
        when(users.findByPhone(CUSTOMER)).thenReturn(Optional.of(User.builder().id(9L).phone(CUSTOMER).name("Asha").defaultLocation(home).build()));
        when(orders.save(any(PartyOrder.class))).thenAnswer(call -> { order = call.getArgument(0); if (order.getId() == null) order.setId(5L); return order; });
        when(orders.findById(5L)).thenAnswer(call -> Optional.of(order));
    }

    private void book(Long locationId) {
        service.createPartyOrder(new PartyOrderCreateRequest(LocalDateTime.now().plusDays(9), 40, List.of("Biryani"), "Block B", "Birthday",
                "PARTY", null, null, null, null, null, locationId), CUSTOMER);
    }
    private void price(String amount) { service.submitEstimate(5L, new PartyOrderEstimateRequest(null, new BigDecimal(amount), null, "INR", null, null, null), "boss", ALL); }
    private void at(PartyOrderStatus status) { assertThat(order.getStatus()).isEqualTo(status); }
    private void refused(org.assertj.core.api.ThrowableAssert.ThrowingCallable call) { assertThatThrownBy(call).isInstanceOf(ResponseStatusException.class); }
    private void cancelByTeam() { service.updateStatus(5L, new PartyOrderStatusUpdateRequest(PartyOrderStatus.CANCELLED), "boss", ALL); }

    @Test void aPartyGoesFromRequestToLastPayment() {
        book(null); at(PartyOrderStatus.NEW);
        price("10000"); at(PartyOrderStatus.ESTIMATE_SENT);
        price("9000"); at(PartyOrderStatus.ESTIMATE_SENT); // changed before the customer answered
        service.acceptEstimate(5L, CUSTOMER); at(PartyOrderStatus.ADVANCE_PENDING);
        assertThat(order.getAdvanceRequiredAmount()).isEqualByComparingTo("2700");
        refused(() -> price("1")); // agreed prices stay

        service.payAdvance(5L, CUSTOMER);
        at(PartyOrderStatus.ADVANCE_PENDING); // the customer's word confirms nothing
        assertThat(order.getAdvancePaid()).isNotEqualTo(true);
        assertThat(order.getAdvanceClaimedAt()).isNotNull();
        refused(() -> service.cancelMyOrder(5L, CUSTOMER));
        service.confirmPayment(5L, false, "boss", ALL);
        at(PartyOrderStatus.ADVANCE_PENDING);
        assertThat(order.getAdvanceClaimedAt()).isNull();
        service.confirmPayment(5L, true, "boss", ALL); at(PartyOrderStatus.CONFIRMED);
        assertThat(order.getAdvancePaidAmount()).isEqualByComparingTo("2700");
        refused(() -> service.confirmPayment(5L, true, "boss", ALL));

        service.markDelivered(5L, "boss", ALL); at(PartyOrderStatus.DELIVERED);
        assertThat(order.getBalanceAmount()).isEqualByComparingTo("6300");
        service.payBalance(5L, CUSTOMER); at(PartyOrderStatus.DELIVERED);
        service.confirmPayment(5L, true, "boss", ALL); at(PartyOrderStatus.COMPLETED);
        assertThat(order.getBalancePaidAmount()).isEqualByComparingTo("6300");
        refused(this::cancelByTeam);
    }

    @Test void anExpiredPriceCanBeReplacedOrCancelled() {
        book(null); price("5000");
        order.setEstimateExpiresAt(Instant.now().minusSeconds(5));
        refused(() -> service.acceptEstimate(5L, CUSTOMER));
        at(PartyOrderStatus.ESTIMATE_EXPIRED);
        price("5200"); at(PartyOrderStatus.ESTIMATE_SENT);
        assertThat(order.getEstimateExpiresAt()).isAfter(Instant.now());
        order.setStatus(PartyOrderStatus.ESTIMATE_EXPIRED);
        service.cancelMyOrder(5L, CUSTOMER); at(PartyOrderStatus.CANCELLED);
    }

    @Test void theTeamCanDeclineADateButCannotSkipAStep() {
        book(null);
        for (PartyOrderStatus skipped : List.of(PartyOrderStatus.CONFIRMED, PartyOrderStatus.COMPLETED, PartyOrderStatus.DELIVERED))
            refused(() -> service.updateStatus(5L, new PartyOrderStatusUpdateRequest(skipped), "boss", ALL));
        service.updateStatus(5L, new PartyOrderStatusUpdateRequest(PartyOrderStatus.UNDER_REVIEW), "boss", ALL); at(PartyOrderStatus.UNDER_REVIEW);
        cancelByTeam(); at(PartyOrderStatus.CANCELLED);
        refused(() -> price("100"));
    }

    @Test void aPriceNeedsAnAmount() {
        book(null);
        refused(() -> service.submitEstimate(5L, new PartyOrderEstimateRequest(List.of(), null, null, "INR", null, null, null), "boss", ALL));
        at(PartyOrderStatus.NEW);
    }

    @Test void theRequestGoesToTheFoodCourtTheCustomerHasOpen() {
        Location other = Location.builder().id(2L).code("B").name("Other").active(true).build();
        when(locations.findById(2L)).thenReturn(Optional.of(other));
        when(locations.findById(3L)).thenReturn(Optional.of(Location.builder().id(3L).code("C").name("Shut").active(false).build()));
        book(2L); assertThat(order.getLocation()).isSameAs(other);
        order = null; book(3L); assertThat(order.getLocation()).isSameAs(home);
        order = null; book(404L); assertThat(order.getLocation()).isSameAs(home);
    }

    @Test void aCallBackRequestIsClearedOnceCalled() {
        book(null); service.requestCallback(5L, CUSTOMER);
        assertThat(order.getCallbackRequested()).isTrue();
        service.markCalled(5L, ALL);
        assertThat(order.getCallbackRequested()).isFalse();
    }

    @Test void oneCostForTheWholePartyGivesTheProfit() {
        book(null);
        service.submitEstimate(5L, new PartyOrderEstimateRequest(null, new BigDecimal("10000"), new BigDecimal("7500"), "INR", null, null, null), "boss", ALL);
        assertThat(order.getEstimatedTotalProfit()).isEqualByComparingTo("2500");
        var dish = new com.broandbro.qrapp.dto.partyorder.PartyOrderMenuItemEstimate("Biryani", null, new BigDecimal("300"), null);
        service.submitEstimate(5L, new PartyOrderEstimateRequest(List.of(dish), null, new BigDecimal("8000"), "INR", null, null, null), "boss", ALL);
        assertThat(order.getEstimatedTotalAmount()).isEqualByComparingTo("12000"); // 300 x 40 guests
        assertThat(order.getEstimatedTotalProfit()).isEqualByComparingTo("4000");
        refused(() -> service.submitEstimate(5L, new PartyOrderEstimateRequest(List.of(dish), null, null, "INR", null, null, null), "boss", ALL));
        price("9000"); // a price alone says nothing about the profit
        assertThat(order.getEstimatedTotalProfit()).isNull();
    }
}
