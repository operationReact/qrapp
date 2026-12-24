package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.SupportTicketService;
import com.broandbro.qrapp.service.UserService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Customer side of the help desk: raise, track and reply to complaints and support requests. */
@RestController
@RequestMapping("/support/tickets")
@RequiredArgsConstructor
public class SupportTicketController {
    private final SupportTicketService service;
    private final UserService userService;

    @Data
    public static class CreateTicketRequest {
        private String type;
        private String category;
        private String subject;
        private String message;
        private Long orderId;
        private Long locationId;
    }

    @Data
    public static class MessageRequest {
        private String message;
    }

    /** Topics per type, so the app shows the same choices the server accepts. */
    @GetMapping("/categories")
    public Map<String, List<String>> categories() {
        return SupportTicketService.CATEGORIES;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@RequestBody CreateTicketRequest body, Authentication authentication) {
        var view = service.create(user(authentication), body.getType(), body.getCategory(), body.getSubject(),
                body.getMessage(), body.getOrderId(), body.getLocationId());
        return ResponseEntity.status(HttpStatus.CREATED).body(detail(view));
    }

    @GetMapping
    public List<Map<String, Object>> mine(Authentication authentication) {
        var mine = service.listMine(user(authentication));
        var labels = service.labels(mine);
        return mine.stream().map(t -> SupportTicketJson.summary(t, false, labels)).toList();
    }

    @GetMapping("/{id}")
    public Map<String, Object> one(@PathVariable Long id, Authentication authentication) {
        return detail(service.getMine(user(authentication), id));
    }

    @PostMapping("/{id}/messages")
    public Map<String, Object> reply(@PathVariable Long id, @RequestBody MessageRequest body, Authentication authentication) {
        return detail(service.replyAsCustomer(user(authentication), id, body == null ? null : body.getMessage()));
    }

    @PostMapping("/{id}/close")
    public Map<String, Object> close(@PathVariable Long id, Authentication authentication) {
        return detail(service.closeAsCustomer(user(authentication), id));
    }

    private User user(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) throw new AccessDeniedException("authentication_required");
        return userService.findByPhone(authentication.getName()).orElseThrow(() -> new AccessDeniedException("authentication_required"));
    }

    private Map<String, Object> detail(SupportTicketService.TicketView view) {
        return SupportTicketJson.detail(view, false, service.labels(List.of(view.ticket())));
    }
}
