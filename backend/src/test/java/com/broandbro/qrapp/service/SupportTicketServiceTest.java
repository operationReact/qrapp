package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.Order;
import com.broandbro.qrapp.entity.SupportTicket;
import com.broandbro.qrapp.entity.SupportTicketMessage;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.repository.OrderRepository;
import com.broandbro.qrapp.repository.SupportTicketMessageRepository;
import com.broandbro.qrapp.repository.SupportTicketRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class SupportTicketServiceTest {
    private SupportTicketRepository tickets;
    private SupportTicketMessageRepository messages;
    private OrderRepository orders;
    private LocationRepository locations;
    private LocationAccessService access;
    private SupportTicketService service;
    private final List<SupportTicketMessage> saved = new ArrayList<>();
    private User customer;

    @BeforeEach
    void setUp() {
        tickets = mock(SupportTicketRepository.class);
        messages = mock(SupportTicketMessageRepository.class);
        orders = mock(OrderRepository.class);
        locations = mock(LocationRepository.class);
        access = mock(LocationAccessService.class);
        service = new SupportTicketService(tickets, messages, orders, locations, access);
        when(tickets.saveAndFlush(any())).thenAnswer(i -> { SupportTicket t = i.getArgument(0); t.setId(42L); return t; });
        when(tickets.save(any())).thenAnswer(i -> i.getArgument(0));
        when(messages.save(any())).thenAnswer(i -> { SupportTicketMessage m = i.getArgument(0); saved.add(m); return m; });
        when(messages.findAllByTicketIdOrderByCreatedAtAscIdAsc(anyLong())).thenAnswer(i -> List.copyOf(saved));
        customer = new User();
        customer.setId(7L);
        customer.setPhone("9000000001");
        customer.setName("Asha");
    }

    private Order order(Long userId, Long locationId) {
        Order o = new Order();
        o.setId(100L);
        o.setUserId(userId);
        Location l = new Location();
        l.setId(locationId);
        o.setLocation(l);
        return o;
    }

    @Test
    void complaintAboutAnOrderTakesTheOrdersFoodCourtAndFoodSafetyIsHighPriority() {
        when(orders.findById(100L)).thenReturn(Optional.of(order(7L, 3L)));
        var view = service.create(customer, "complaint", "food_safety", " Found a hair ", "Found a hair in my dosa.", 100L, null);
        SupportTicket t = view.ticket();
        assertEquals("COMPLAINT", t.getTicketType());
        assertEquals("FOOD_SAFETY", t.getCategory());
        assertEquals("HIGH", t.getPriority());
        assertEquals(3L, t.getLocationId());
        assertEquals("OPEN", t.getStatus());
        assertEquals("Found a hair", t.getSubject());
        assertEquals("CUSTOMER", view.messages().get(0).getAuthorType());
        assertEquals("HD-00042", SupportTicketService.reference(t.getId()));
    }

    @Test
    void photoReportsReachTheQueueOnceAsHighPriority() {
        assertTrue(service.createPhotoReport(customer, 9L, 3L, "Reason: It is spam or misleading."));
        assertTrue(saved.get(0).getBody().contains("photo #9"));
        when(tickets.existsByUserIdAndCategoryAndSubjectAndStatusIn(eq(7L), eq("PHOTO_REPORT"), eq("Reported photo #9"), any())).thenReturn(true);
        assertTrue(service.createPhotoReport(customer, 9L, 3L, "again"));
        verify(tickets, times(1)).saveAndFlush(argThat(t -> "HIGH".equals(t.getPriority()) && t.getLocationId() == 3L));
        when(tickets.countByUserIdAndCategoryAndStatusIn(eq(7L), eq("PHOTO_REPORT"), any())).thenReturn(20L);
        assertFalse(service.createPhotoReport(customer, 10L, 3L, "more"));
        assertThrows(IllegalArgumentException.class, () -> service.create(customer, "COMPLAINT", "PHOTO_REPORT", "x", "y", null, null));
    }

    @Test
    void rejectsWrongTopicSomeoneElsesOrderAndADuplicateOpenComplaint() {
        assertThrows(IllegalArgumentException.class, () -> service.create(customer, "SUPPORT", "FOOD_SAFETY", "x", "y", null, null));
        when(orders.findById(100L)).thenReturn(Optional.of(order(99L, 3L)));
        assertThrows(IllegalArgumentException.class, () -> service.create(customer, "COMPLAINT", "FOOD_QUALITY", "x", "y", 100L, null));
        when(orders.findById(100L)).thenReturn(Optional.of(order(7L, 3L)));
        when(tickets.existsByOrderIdAndTicketTypeAndStatusIn(eq(100L), eq("COMPLAINT"), any())).thenReturn(true);
        assertThrows(IllegalArgumentException.class, () -> service.create(customer, "COMPLAINT", "FOOD_QUALITY", "x", "y", 100L, null));
        when(tickets.countByUserIdAndStatusIn(eq(7L), any())).thenReturn(5L);
        assertThrows(IllegalArgumentException.class, () -> service.create(customer, "SUPPORT", "WALLET", "x", "y", null, null));
    }

    private SupportTicket existing(String status, Long locationId) {
        SupportTicket t = new SupportTicket();
        t.setId(42L);
        t.setUserId(7L);
        t.setStatus(status);
        t.setLocationId(locationId);
        when(tickets.findByIdForUpdate(42L)).thenReturn(Optional.of(t));
        when(tickets.findById(42L)).thenReturn(Optional.of(t));
        return t;
    }

    @Test
    void customerReplyReopensResolvedButClosedIsFinal() {
        SupportTicket t = existing("RESOLVED", 3L);
        service.replyAsCustomer(customer, 42L, "Still not refunded");
        assertEquals("OPEN", t.getStatus());
        assertNull(t.getResolvedAt());
        assertTrue(saved.stream().anyMatch(m -> "SYSTEM".equals(m.getAuthorType())));

        t.setStatus("WAITING_ON_CUSTOMER");
        service.replyAsCustomer(customer, 42L, "Here is the photo");
        assertEquals("IN_PROGRESS", t.getStatus());

        service.closeAsCustomer(customer, 42L);
        assertEquals("CLOSED", t.getStatus());
        assertThrows(IllegalArgumentException.class, () -> service.replyAsCustomer(customer, 42L, "hello"));
    }

    @Test
    void customersCannotSeeOtherPeoplesTickets() {
        SupportTicket t = existing("OPEN", 3L);
        t.setUserId(8L);
        assertThrows(IllegalArgumentException.class, () -> service.getMine(customer, 42L));
    }

    @Test
    void staffOnlyHandleTheirFoodCourtsAndReplyMovesOpenToInProgress() {
        User staff = new User();
        staff.setId(50L);
        staff.setName("Ravi");
        SupportTicket t = existing("OPEN", 3L);
        when(access.resolveDashboardLocationScope(staff, null)).thenReturn(Optional.of(List.of(3L)));
        when(access.canAccessLocation(staff, 3L)).thenReturn(true);
        service.replyAsStaff(staff, 42L, "Sorry about this, refund started.", null);
        assertEquals("IN_PROGRESS", t.getStatus());
        assertNotNull(t.getLastStaffMessageAt());

        service.updateStatus(staff, 42L, "RESOLVED");
        assertEquals("RESOLVED", t.getStatus());
        assertNotNull(t.getResolvedAt());
        assertThrows(IllegalArgumentException.class, () -> service.updateStatus(staff, 42L, "CLOSED"));

        when(access.canAccessLocation(staff, 3L)).thenReturn(false);
        assertThrows(AccessDeniedException.class, () -> service.getForStaff(staff, 42L));
        t.setLocationId(null);
        assertThrows(AccessDeniedException.class, () -> service.getForStaff(staff, 42L));
        when(access.resolveDashboardLocationScope(staff, null)).thenReturn(Optional.empty());
        assertDoesNotThrow(() -> service.getForStaff(staff, 42L));
    }

    @Test
    void referencesCanBeSearched() {
        assertEquals(42L, SupportTicketService.parseReference("hd-00042"));
        assertEquals(42L, SupportTicketService.parseReference("42"));
        assertNull(SupportTicketService.parseReference("dosa"));
    }

    @Test
    void labelsNameTheOrderAndFoodCourt() {
        SupportTicket t = new SupportTicket();
        t.setOrderId(100L);
        t.setLocationId(3L);
        Order o = order(7L, 3L);
        o.setOrderNumber("MT-20261224-17");
        Location l = new Location();
        l.setId(3L);
        l.setName("Meenakshi Towers");
        when(orders.findAllById(anyIterable())).thenReturn(List.of(o));
        when(locations.findAllById(anyIterable())).thenReturn(List.of(l));

        var labels = service.labels(List.of(t));

        assertEquals("MT-20261224-17", labels.orderNumbers().get(100L));
        assertEquals("Meenakshi Towers", labels.locationNames().get(3L));
    }
}
