package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.SupportTicket;
import com.broandbro.qrapp.entity.SupportTicketMessage;
import com.broandbro.qrapp.service.SupportTicketService;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** JSON shapes for help desk tickets. Customers never see staff names, phone numbers or internal flags. */
final class SupportTicketJson {
    private SupportTicketJson() {}

    static Map<String, Object> summary(SupportTicket t, boolean forStaff, SupportTicketService.Labels labels) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", t.getId());
        m.put("reference", SupportTicketService.reference(t.getId()));
        m.put("type", t.getTicketType());
        m.put("category", t.getCategory());
        m.put("subject", t.getSubject());
        m.put("status", t.getStatus());
        m.put("priority", t.getPriority());
        m.put("orderId", t.getOrderId());
        m.put("orderNumber", t.getOrderId() == null ? null : labels.orderNumbers().get(t.getOrderId()));
        m.put("locationId", t.getLocationId());
        m.put("locationName", t.getLocationId() == null ? null : labels.locationNames().get(t.getLocationId()));
        m.put("createdAt", t.getCreatedAt());
        m.put("updatedAt", t.getUpdatedAt());
        m.put("resolvedAt", t.getResolvedAt());
        if (forStaff) {
            m.put("customerName", t.getCustomerName());
            m.put("customerPhone", t.getCustomerPhone());
            m.put("unread", newer(t.getLastCustomerMessageAt(), t.getStaffSeenAt()));
        } else {
            m.put("unread", newer(t.getLastStaffMessageAt(), t.getCustomerSeenAt()));
        }
        return m;
    }

    static Map<String, Object> detail(SupportTicketService.TicketView view, boolean forStaff, SupportTicketService.Labels labels) {
        Map<String, Object> m = summary(view.ticket(), forStaff, labels);
        m.put("unread", false);
        List<Map<String, Object>> thread = view.messages().stream().map(msg -> message(msg, forStaff)).toList();
        m.put("messages", thread);
        return m;
    }

    private static Map<String, Object> message(SupportTicketMessage msg, boolean forStaff) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", msg.getId());
        m.put("authorType", msg.getAuthorType());
        String name = msg.getAuthorName();
        if ("STAFF".equals(msg.getAuthorType()) && !forStaff) name = "Support team";
        m.put("authorName", name);
        m.put("body", msg.getBody());
        m.put("createdAt", msg.getCreatedAt());
        return m;
    }

    private static boolean newer(java.time.LocalDateTime a, java.time.LocalDateTime b) {
        return a != null && (b == null || a.isAfter(b)) && !Objects.equals(a, b);
    }
}
