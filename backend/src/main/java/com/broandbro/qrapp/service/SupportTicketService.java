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
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

/**
 * Help desk: customers raise complaints or support requests and talk to staff in a thread.
 * Complaints are about something that went wrong; support requests are questions and help.
 */
@Service
@RequiredArgsConstructor
public class SupportTicketService {

    public static final String TYPE_COMPLAINT = "COMPLAINT";
    public static final String TYPE_SUPPORT = "SUPPORT";

    public static final String OPEN = "OPEN";
    public static final String IN_PROGRESS = "IN_PROGRESS";
    public static final String WAITING_ON_CUSTOMER = "WAITING_ON_CUSTOMER";
    public static final String RESOLVED = "RESOLVED";
    public static final String CLOSED = "CLOSED";
    public static final List<String> ACTIVE_STATUSES = List.of(OPEN, IN_PROGRESS, WAITING_ON_CUSTOMER);
    public static final List<String> ALL_STATUSES = List.of(OPEN, IN_PROGRESS, WAITING_ON_CUSTOMER, RESOLVED, CLOSED);

    /** Category ids by ticket type, in the order customers see them. */
    public static final Map<String, List<String>> CATEGORIES = Map.of(
            TYPE_COMPLAINT, List.of("WRONG_OR_MISSING_ITEM", "FOOD_QUALITY", "FOOD_SAFETY", "LONG_WAIT",
                    "STAFF_BEHAVIOUR", "HYGIENE", "BILLING", "OTHER"),
            TYPE_SUPPORT, List.of("ORDER_HELP", "PAYMENT_REFUND", "WALLET", "PRE_ORDER", "PARTY_ORDER",
                    "ACCOUNT_LOGIN", "APP_PROBLEM", "FEEDBACK", "OTHER"));
    private static final Set<String> HIGH_PRIORITY = Set.of("FOOD_SAFETY", "HYGIENE");

    /** Raised by the Report and Block buttons on shared photos, not from the Help Centre form. */
    public static final String PHOTO_REPORT = "PHOTO_REPORT";

    static final int MAX_ACTIVE_TICKETS_PER_CUSTOMER = 5;
    static final int MAX_ACTIVE_PHOTO_REPORTS = 20;
    static final String STAFF_DISPLAY_NAME = "Support team";

    private final SupportTicketRepository tickets;
    private final SupportTicketMessageRepository messages;
    private final OrderRepository orders;
    private final LocationRepository locations;
    private final LocationAccessService locationAccess;

    public record TicketView(SupportTicket ticket, List<SupportTicketMessage> messages) {}

    /** Display names for the orders and food courts a page of tickets points at. */
    public record Labels(Map<Long, String> orderNumbers, Map<Long, String> locationNames) {
        public static final Labels NONE = new Labels(Map.of(), Map.of());
    }

    @Transactional(readOnly = true)
    public Labels labels(java.util.Collection<SupportTicket> page) {
        java.util.Set<Long> orderIds = new java.util.HashSet<>();
        java.util.Set<Long> locationIds = new java.util.HashSet<>();
        for (SupportTicket t : page) {
            if (t.getOrderId() != null) orderIds.add(t.getOrderId());
            if (t.getLocationId() != null) locationIds.add(t.getLocationId());
        }
        Map<Long, String> orderNumbers = new java.util.HashMap<>();
        if (!orderIds.isEmpty()) orders.findAllById(orderIds).forEach(o -> {
            if (o.getOrderNumber() != null) orderNumbers.put(o.getId(), o.getOrderNumber());
        });
        Map<Long, String> locationNames = new java.util.HashMap<>();
        if (!locationIds.isEmpty()) locations.findAllById(locationIds).forEach(l -> {
            if (l.getName() != null) locationNames.put(l.getId(), l.getName());
        });
        return new Labels(orderNumbers, locationNames);
    }

    // ── Customer ─────────────────────────────────────────────────────────────

    @Transactional
    public TicketView create(User user, String type, String category, String subject, String message, Long orderId, Long locationId) {
        requireCustomer(user);
        String t = type == null ? "" : type.trim().toUpperCase(Locale.ROOT);
        if (!CATEGORIES.containsKey(t)) throw new IllegalArgumentException("Choose Complaint or Support request.");
        String c = category == null ? "" : category.trim().toUpperCase(Locale.ROOT);
        if (!CATEGORIES.get(t).contains(c)) throw new IllegalArgumentException("Choose a topic for your request.");
        String s = clean(subject, 140, "Add a short title.");
        String body = clean(message, 2000, "Describe what happened.");
        if (tickets.countByUserIdAndStatusIn(user.getId(), ACTIVE_STATUSES) >= MAX_ACTIVE_TICKETS_PER_CUSTOMER)
            throw new IllegalArgumentException("You already have " + MAX_ACTIVE_TICKETS_PER_CUSTOMER
                    + " open requests. Please reply on one of them, or wait for them to be resolved.");

        Long resolvedLocation = null;
        if (orderId != null) {
            Order order = orders.findById(orderId).filter(o -> owns(user, o))
                    .orElseThrow(() -> new IllegalArgumentException("We couldn't find that order on your account."));
            if (TYPE_COMPLAINT.equals(t) && tickets.existsByOrderIdAndTicketTypeAndStatusIn(orderId, TYPE_COMPLAINT, ACTIVE_STATUSES))
                throw new IllegalArgumentException("A complaint is already open for this order. You can add details to it from Help & Support.");
            resolvedLocation = order.getLocation() == null ? null : order.getLocation().getId();
        } else if (locationId != null) {
            resolvedLocation = locations.findById(locationId).filter(l -> Boolean.TRUE.equals(l.getActive()))
                    .map(Location::getId)
                    .orElseThrow(() -> new IllegalArgumentException("Select a valid food court."));
        }

        return open(user, t, c, s, body, HIGH_PRIORITY.contains(c), orderId, resolvedLocation);
    }

    /** Puts a reported photo in the Help Desk queue. Reporting the same photo again is ignored.
     *  False means this customer already has too many reports waiting. */
    @Transactional
    public boolean createPhotoReport(User user, Long photoId, Long locationId, String detail) {
        requireCustomer(user);
        String subject = "Reported photo #" + photoId;
        if (tickets.existsByUserIdAndCategoryAndSubjectAndStatusIn(user.getId(), PHOTO_REPORT, subject, ACTIVE_STATUSES)) return true;
        if (tickets.countByUserIdAndCategoryAndStatusIn(user.getId(), PHOTO_REPORT, ACTIVE_STATUSES) >= MAX_ACTIVE_PHOTO_REPORTS) return false;
        open(user, TYPE_COMPLAINT, PHOTO_REPORT, subject,
                "Hall of Happiness photo #" + photoId + " was reported. " + detail, true, null, locationId);
        return true;
    }

    private TicketView open(User user, String t, String c, String s, String body, boolean high, Long orderId, Long resolvedLocation) {
        LocalDateTime now = BusinessTime.now();
        SupportTicket ticket = new SupportTicket();
        ticket.setTicketType(t);
        ticket.setCategory(c);
        ticket.setSubject(s);
        ticket.setStatus(OPEN);
        ticket.setPriority(high ? "HIGH" : "NORMAL");
        ticket.setUserId(user.getId());
        ticket.setCustomerName(user.getName());
        ticket.setCustomerPhone(user.getPhone());
        ticket.setLocationId(resolvedLocation);
        ticket.setOrderId(orderId);
        ticket.setCreatedAt(now);
        ticket.setUpdatedAt(now);
        ticket.setLastCustomerMessageAt(now);
        ticket.setCustomerSeenAt(now);
        SupportTicket saved = tickets.saveAndFlush(ticket);
        SupportTicketMessage first = addMessage(saved.getId(), "CUSTOMER", user.getName(), body, now);
        return new TicketView(saved, List.of(first));
    }

    @Transactional(readOnly = true)
    public List<SupportTicket> listMine(User user) {
        requireCustomer(user);
        return tickets.findTop50ByUserIdOrderByUpdatedAtDesc(user.getId());
    }

    /** Opening a ticket marks staff replies as read. */
    @Transactional
    public TicketView getMine(User user, Long ticketId) {
        SupportTicket ticket = mine(user, ticketId, false);
        ticket.setCustomerSeenAt(BusinessTime.now());
        tickets.save(ticket);
        return new TicketView(ticket, messages.findAllByTicketIdOrderByCreatedAtAscIdAsc(ticketId));
    }

    /** A reply on a resolved ticket reopens it; closed tickets are final. */
    @Transactional
    public TicketView replyAsCustomer(User user, Long ticketId, String message) {
        SupportTicket ticket = mine(user, ticketId, true);
        if (CLOSED.equals(ticket.getStatus()))
            throw new IllegalArgumentException("This request is closed. Please raise a new one if you still need help.");
        String body = clean(message, 2000, "Write a message.");
        LocalDateTime now = BusinessTime.now();
        if (RESOLVED.equals(ticket.getStatus())) {
            ticket.setResolvedAt(null);
            ticket.setStatus(OPEN);
            addMessage(ticketId, "SYSTEM", null, "Reopened by the customer.", now);
        } else if (WAITING_ON_CUSTOMER.equals(ticket.getStatus())) {
            ticket.setStatus(IN_PROGRESS);
        }
        addMessage(ticketId, "CUSTOMER", user.getName(), body, now);
        ticket.setLastCustomerMessageAt(now);
        ticket.setCustomerSeenAt(now);
        ticket.setUpdatedAt(now);
        tickets.save(ticket);
        return new TicketView(ticket, messages.findAllByTicketIdOrderByCreatedAtAscIdAsc(ticketId));
    }

    /** The customer confirms the issue is sorted. */
    @Transactional
    public TicketView closeAsCustomer(User user, Long ticketId) {
        SupportTicket ticket = mine(user, ticketId, true);
        if (CLOSED.equals(ticket.getStatus())) return new TicketView(ticket, messages.findAllByTicketIdOrderByCreatedAtAscIdAsc(ticketId));
        LocalDateTime now = BusinessTime.now();
        ticket.setStatus(CLOSED);
        if (ticket.getResolvedAt() == null) ticket.setResolvedAt(now);
        ticket.setUpdatedAt(now);
        addMessage(ticketId, "SYSTEM", null, "Closed by the customer.", now);
        tickets.save(ticket);
        return new TicketView(ticket, messages.findAllByTicketIdOrderByCreatedAtAscIdAsc(ticketId));
    }

    // ── Staff ────────────────────────────────────────────────────────────────

    /**
     * The queue for the staff member's food courts. Super Admins see every ticket, including those
     * not tied to a food court; other staff only see their own food courts' tickets.
     */
    @Transactional(readOnly = true)
    public Page<SupportTicket> queue(User staff, Long locationId, String type, String status, String query, int page, int size) {
        Optional<List<Long>> scope = locationAccess.resolveDashboardLocationScope(staff, locationId);
        Specification<SupportTicket> spec = spec(scope, type, status, query);
        return tickets.findAll(spec, PageRequest.of(Math.max(0, page), Math.min(Math.max(size, 1), 100),
                Sort.by(Sort.Order.desc("updatedAt"), Sort.Order.desc("id"))));
    }

    @Transactional(readOnly = true)
    public Map<String, Long> queueCounts(User staff, Long locationId) {
        Optional<List<Long>> scope = locationAccess.resolveDashboardLocationScope(staff, locationId);
        Map<String, Long> counts = new LinkedHashMap<>();
        for (String s : ACTIVE_STATUSES) counts.put(s, tickets.count(spec(scope, null, s, null)));
        counts.put("ACTIVE_COMPLAINTS", tickets.count(spec(scope, TYPE_COMPLAINT, "ACTIVE", null)));
        counts.put("ACTIVE_SUPPORT", tickets.count(spec(scope, TYPE_SUPPORT, "ACTIVE", null)));
        return counts;
    }

    /** Opening a ticket marks customer messages as read for staff. */
    @Transactional
    public TicketView getForStaff(User staff, Long ticketId) {
        SupportTicket ticket = forStaff(staff, ticketId, false);
        ticket.setStaffSeenAt(BusinessTime.now());
        tickets.save(ticket);
        return new TicketView(ticket, messages.findAllByTicketIdOrderByCreatedAtAscIdAsc(ticketId));
    }

    /** Staff reply; optionally moves the ticket to a new status in the same step. */
    @Transactional
    public TicketView replyAsStaff(User staff, Long ticketId, String message, String nextStatus) {
        SupportTicket ticket = forStaff(staff, ticketId, true);
        if (CLOSED.equals(ticket.getStatus()))
            throw new IllegalArgumentException("This request is closed by the customer. They can raise a new one.");
        String body = clean(message, 2000, "Write a reply.");
        LocalDateTime now = BusinessTime.now();
        addMessage(ticketId, "STAFF", staffName(staff), body, now);
        ticket.setLastStaffMessageAt(now);
        ticket.setStaffSeenAt(now);
        String target = nextStatus == null || nextStatus.isBlank() ? (OPEN.equals(ticket.getStatus()) ? IN_PROGRESS : ticket.getStatus()) : nextStatus;
        applyStatus(ticket, target, staff, now, false);
        ticket.setUpdatedAt(now);
        tickets.save(ticket);
        return new TicketView(ticket, messages.findAllByTicketIdOrderByCreatedAtAscIdAsc(ticketId));
    }

    @Transactional
    public TicketView updateStatus(User staff, Long ticketId, String nextStatus) {
        SupportTicket ticket = forStaff(staff, ticketId, true);
        LocalDateTime now = BusinessTime.now();
        applyStatus(ticket, nextStatus, staff, now, true);
        ticket.setUpdatedAt(now);
        tickets.save(ticket);
        return new TicketView(ticket, messages.findAllByTicketIdOrderByCreatedAtAscIdAsc(ticketId));
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    private void applyStatus(SupportTicket ticket, String next, User staff, LocalDateTime now, boolean logChange) {
        String target = next == null ? "" : next.trim().toUpperCase(Locale.ROOT);
        if (!ALL_STATUSES.contains(target) || CLOSED.equals(target))
            throw new IllegalArgumentException("Choose Open, In progress, Waiting on customer or Resolved.");
        if (CLOSED.equals(ticket.getStatus()))
            throw new IllegalArgumentException("This request is closed by the customer.");
        if (target.equals(ticket.getStatus())) return;
        ticket.setStatus(target);
        ticket.setResolvedAt(RESOLVED.equals(target) ? now : null);
        if (logChange) addMessage(ticket.getId(), "SYSTEM", null, "Status changed to " + label(target) + " by " + staffName(staff) + ".", now);
    }

    static String label(String status) {
        return switch (status) {
            case OPEN -> "Open";
            case IN_PROGRESS -> "In progress";
            case WAITING_ON_CUSTOMER -> "Waiting on customer";
            case RESOLVED -> "Resolved";
            case CLOSED -> "Closed";
            default -> status;
        };
    }

    static Specification<SupportTicket> spec(Optional<List<Long>> scope, String type, String status, String query) {
        return (root, cq, cb) -> {
            List<Predicate> where = new ArrayList<>();
            if (scope.isPresent()) {
                List<Long> ids = scope.get();
                where.add(ids.isEmpty() ? cb.disjunction() : root.get("locationId").in(ids));
            }
            if (type != null && !type.isBlank()) where.add(cb.equal(root.get("ticketType"), type.trim().toUpperCase(Locale.ROOT)));
            if (status != null && !status.isBlank()) {
                String s = status.trim().toUpperCase(Locale.ROOT);
                if ("ACTIVE".equals(s)) where.add(root.get("status").in(ACTIVE_STATUSES));
                else if ("DONE".equals(s)) where.add(root.get("status").in(List.of(RESOLVED, CLOSED)));
                else where.add(cb.equal(root.get("status"), s));
            }
            if (query != null && !query.isBlank()) {
                String q = query.trim().toLowerCase(Locale.ROOT);
                String like = "%" + q.replace("%", "").replace("_", "") + "%";
                List<Predicate> any = new ArrayList<>();
                any.add(cb.like(cb.lower(root.get("subject")), like));
                any.add(cb.like(cb.lower(cb.coalesce(root.get("customerName"), "")), like));
                any.add(cb.like(cb.coalesce(root.get("customerPhone"), ""), like));
                Long id = parseReference(q);
                if (id != null) any.add(cb.equal(root.get("id"), id));
                where.add(cb.or(any.toArray(Predicate[]::new)));
            }
            return cb.and(where.toArray(Predicate[]::new));
        };
    }

    /** Ticket reference shown to people, e.g. HD-00042. */
    public static String reference(Long id) {
        return id == null ? "" : String.format("HD-%05d", id);
    }

    static Long parseReference(String q) {
        String digits = q.toLowerCase(Locale.ROOT).replaceFirst("^hd-?", "");
        if (!digits.matches("\\d{1,12}")) return null;
        return Long.parseLong(digits);
    }

    private SupportTicket mine(User user, Long ticketId, boolean lock) {
        requireCustomer(user);
        Optional<SupportTicket> found = lock ? tickets.findByIdForUpdate(ticketId) : tickets.findById(ticketId);
        return found.filter(t -> Objects.equals(t.getUserId(), user.getId()))
                .orElseThrow(() -> new IllegalArgumentException("We couldn't find that request."));
    }

    private SupportTicket forStaff(User staff, Long ticketId, boolean lock) {
        Optional<SupportTicket> found = lock ? tickets.findByIdForUpdate(ticketId) : tickets.findById(ticketId);
        SupportTicket ticket = found.orElseThrow(() -> new IllegalArgumentException("Ticket not found."));
        boolean superAdmin = locationAccess.resolveDashboardLocationScope(staff, null).isEmpty();
        boolean allowed = superAdmin
                || (ticket.getLocationId() != null && locationAccess.canAccessLocation(staff, ticket.getLocationId()));
        if (!allowed) throw new AccessDeniedException("ticket_access_denied");
        return ticket;
    }

    private SupportTicketMessage addMessage(Long ticketId, String authorType, String authorName, String body, LocalDateTime at) {
        SupportTicketMessage m = new SupportTicketMessage();
        m.setTicketId(ticketId);
        m.setAuthorType(authorType);
        m.setAuthorName(authorName == null || authorName.isBlank() ? null : authorName.trim());
        m.setBody(body);
        m.setCreatedAt(at);
        return messages.save(m);
    }

    private static boolean owns(User user, Order order) {
        return (user.getId() != null && user.getId().equals(order.getUserId()))
                || (user.getPhone() != null && user.getPhone().equals(order.getPhone()));
    }

    private static void requireCustomer(User user) {
        if (user == null || user.getId() == null) throw new AccessDeniedException("authentication_required");
    }

    private static String staffName(User staff) {
        String name = staff == null ? null : staff.getName();
        return name == null || name.isBlank() ? "Staff" : name.trim();
    }

    private static String clean(String value, int max, String emptyMessage) {
        String v = value == null ? "" : value.strip();
        if (v.isEmpty()) throw new IllegalArgumentException(emptyMessage);
        if (v.length() > max) throw new IllegalArgumentException("Please keep it under " + max + " characters.");
        return v;
    }
}
