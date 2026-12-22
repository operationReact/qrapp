package com.broandbro.qrapp.service;

import com.broandbro.qrapp.config.PhonePeProperties;
import com.broandbro.qrapp.entity.Order;
import com.broandbro.qrapp.entity.PhonePePayment;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.repository.PhonePePaymentRepository;
import com.broandbro.qrapp.time.BusinessTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class PhonePePaymentServiceTest {
    private static final String REF = "BBO-0123456789abcdef0123456789abcdef";

    private final PhonePePaymentRepository payments = mock(PhonePePaymentRepository.class);
    private final OrderRepository orders = mock(OrderRepository.class);
    private final PhonePeClient client = mock(PhonePeClient.class);
    private final OrderService orderService = mock(OrderService.class);
    private final WalletService walletService = mock(WalletService.class);
    private PhonePePaymentService service;
    private PhonePePayment payment;

    @BeforeEach
    void setUp() {
        service = new PhonePePaymentService(payments, orders, client, orderService, walletService, new PhonePeProperties(),
                "https://broandbro.in,https://www.broandbro.in", mock(PlatformTransactionManager.class));
        payment = new PhonePePayment();
        payment.setMerchantOrderId(REF);
        payment.setPurpose(PhonePePayment.PURPOSE_ORDER);
        payment.setOrderId(10L);
        payment.setAmountPaise(15000);
        payment.setState(PhonePePayment.STATE_PENDING);
        payment.setCreatedAt(BusinessTime.now());
        when(payments.findByMerchantOrderId(REF)).thenReturn(Optional.of(payment));
        when(payments.findForUpdate(REF)).thenReturn(Optional.of(payment));
    }

    private void phonePeSays(String state, long amount) {
        when(client.paymentStatus(REF)).thenReturn(new PhonePeClient.PaymentStatus(state, amount, "OMO1", "OM9", "UPI_INTENT", null));
    }

    @Test
    void aConfirmedPaymentPaysTheOrderExactlyOnce() {
        phonePeSays("COMPLETED", 15000);
        service.refresh(REF); // webhook
        service.refresh(REF); // return page
        verify(orderService, times(1)).markOrderPaidByPhonePe(10L);
        assertThat(payment.getState()).isEqualTo(PhonePePayment.STATE_COMPLETED);
        assertThat(payment.getNextCheckAt()).isNull();
    }

    @Test
    void aDifferentAmountIsNeverFulfilled() {
        phonePeSays("COMPLETED", 100);
        service.refresh(REF);
        assertThat(payment.getState()).isEqualTo(PhonePePayment.STATE_REVIEW);
        verifyNoInteractions(orderService, walletService);
    }

    @Test
    void aFailedPaymentClosesTheOrderButLateMoneyIsStillApplied() {
        phonePeSays("FAILED", 15000);
        service.refresh(REF);
        verify(orderService).cancelUnpaidOrder(eq(10L), anyString());
        phonePeSays("COMPLETED", 15000);
        service.refresh(REF);
        verify(orderService).markOrderPaidByPhonePe(10L); // which refunds a cancelled order
    }

    @Test
    void aWalletTopUpIsCreditedOnce() {
        payment.setPurpose(PhonePePayment.PURPOSE_WALLET_TOPUP);
        payment.setOrderId(null);
        phonePeSays("COMPLETED", 15000);
        service.refresh(REF);
        service.refresh(REF);
        verify(walletService, times(1)).completePhonePeTopUp(REF);
    }

    @Test
    void anOutageLeavesThePaymentPending() {
        when(client.paymentStatus(REF)).thenThrow(new IllegalStateException("down"));
        Map<String, Object> view = service.view(REF).orElseThrow();
        assertThat(view.get("state")).isEqualTo("PENDING");
        verifyNoInteractions(orderService, walletService);
    }

    @Test
    void theReturnPageCannotHammerPhonePe() {
        payment.setLastCheckedAt(BusinessTime.now());
        service.view(REF);
        verify(client, never()).paymentStatus(any());
    }

    @Test
    void oneUnreadablePaymentDoesNotStopTheSweep() {
        PhonePePayment broken = new PhonePePayment();
        broken.setMerchantOrderId("BBO-broken");
        broken.setState(PhonePePayment.STATE_PENDING);
        broken.setCreatedAt(BusinessTime.now());
        when(payments.findByMerchantOrderId("BBO-broken")).thenReturn(Optional.of(broken));
        when(payments.findForUpdate("BBO-broken")).thenReturn(Optional.of(broken));
        when(client.isEnabled()).thenReturn(true);
        when(client.paymentStatus("BBO-broken")).thenThrow(new IllegalStateException("down"));
        when(payments.findTop30ByStateAndNextCheckAtLessThanEqualOrderByNextCheckAtAsc(any(), any()))
                .thenReturn(List.of(broken, payment));
        phonePeSays("COMPLETED", 15000);
        service.sweepPending();
        verify(orderService).markOrderPaidByPhonePe(10L);
        assertThat(broken.getNextCheckAt()).isAfter(BusinessTime.now());
    }

    @Test
    void customersReturnToTheSiteTheyPaidFromAndNeverToAnUnknownOne() {
        when(client.createCheckout(anyString(), anyLong(), anyString(), anyLong()))
                .thenReturn(new PhonePeClient.Checkout("OMO1", "https://mercury.phonepe.com/x"));
        Order order = new Order();
        order.setId(10L);
        service.startOrderPayment(order, 15000, "https://www.broandbro.in");
        service.startOrderPayment(order, 15000, "https://evil.example");
        ArgumentCaptor<String> url = ArgumentCaptor.forClass(String.class);
        verify(client, times(2)).createCheckout(startsWith("BBO-"), eq(15000L), url.capture(), anyLong());
        assertThat(url.getAllValues().get(0)).startsWith("https://www.broandbro.in/payment-return?ref=BBO-");
        assertThat(url.getAllValues().get(1)).startsWith("https://broandbro.in/payment-return?ref=BBO-");
        assertThatThrownBy(() -> service.startOrderPayment(order, 99, null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void walletTopUpChargesPaiseForRupees() {
        when(client.createCheckout(anyString(), anyLong(), anyString(), anyLong()))
                .thenReturn(new PhonePeClient.Checkout("OMO1", "https://mercury.phonepe.com/x"));
        when(walletService.validateTopUpAmount(500L)).thenReturn(new BigDecimal("500.00"));
        User user = new User();
        user.setId(4L);
        String ref = (String) service.startWalletTopUp(user, 500L, null).get("reference");
        verify(client).createCheckout(eq(ref), eq(50000L), anyString(), anyLong());
        verify(walletService).recordPendingPhonePeTopUp(user, new BigDecimal("500.00"), ref);
    }
}
