package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.SupportTicketService;
import com.broandbro.qrapp.service.UserService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/** Staff side of the help desk. Admins and Managers see their food courts' tickets; Super Admins see all. */
@RestController
@RequestMapping("/admin/support/tickets")
@RequiredArgsConstructor
public class AdminSupportTicketController {
    private final SupportTicketService service;
    private final UserService userService;
    private final LocationAccessService locationAccess;

    @Data
    public static class ReplyRequest {
        private String message;
        private String status;
    }

    @Data
    public static class StatusRequest {
        private String status;
    }

    @GetMapping
    public Map<String, Object> queue(@RequestParam(required = false) Long locationId,
                                     @RequestParam(required = false) String type,
                                     @RequestParam(required = false, defaultValue = "ACTIVE") String status,
                                     @RequestParam(required = false) String q,
                                     @RequestParam(defaultValue = "0") int page,
                                     @RequestParam(defaultValue = "30") int size,
                                     Authentication authentication) {
        User staff = staff(authentication, locationId);
        var result = service.queue(staff, locationId, type, status, q, page, size);
        Map<String, Object> body = new LinkedHashMap<>();
        var labels = service.labels(result.getContent());
        body.put("items", result.getContent().stream().map(t -> SupportTicketJson.summary(t, true, labels)).toList());
        body.put("page", result.getNumber());
        body.put("totalPages", result.getTotalPages());
        body.put("totalItems", result.getTotalElements());
        body.put("counts", service.queueCounts(staff, locationId));
        return body;
    }

    @GetMapping("/{id}")
    public Map<String, Object> one(@PathVariable Long id, Authentication authentication) {
        return detail(service.getForStaff(staff(authentication, null), id));
    }

    @PostMapping("/{id}/messages")
    public Map<String, Object> reply(@PathVariable Long id, @RequestBody ReplyRequest body, Authentication authentication) {
        return detail(service.replyAsStaff(staff(authentication, null), id,
                body == null ? null : body.getMessage(), body == null ? null : body.getStatus()));
    }

    @PatchMapping("/{id}/status")
    public Map<String, Object> status(@PathVariable Long id, @RequestBody StatusRequest body, Authentication authentication) {
        return detail(service.updateStatus(staff(authentication, null), id, body == null ? null : body.getStatus()));
    }

    private User staff(Authentication authentication, Long locationId) {
        if (authentication == null || authentication.getName() == null) throw new AccessDeniedException("authentication_required");
        User user = userService.findByPhone(authentication.getName()).orElseThrow(() -> new AccessDeniedException("authentication_required"));
        locationAccess.requireNonKitchenAdmin(user, locationId);
        return user;
    }

    private Map<String, Object> detail(SupportTicketService.TicketView view) {
        return SupportTicketJson.detail(view, true, service.labels(java.util.List.of(view.ticket())));
    }
}
