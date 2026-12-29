package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.service.WebPushService;
import java.util.Map;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** Turns alerts on or off for the device in someone's hand. */
@RestController
@RequestMapping("/api/admin/alerts")
@PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
public class WebPushController {
    private final WebPushService push;
    private final UserService users;

    public WebPushController(WebPushService push, UserService users) { this.push = push; this.users = users; }

    public record Keys(String p256dh, String auth) {}
    /** What the browser's own PushSubscription looks like as JSON. */
    public record Device(String endpoint, Keys keys) {}

    @GetMapping("/key")
    public Map<String, String> key() { return Map.of("key", push.publicKey()); }

    @PostMapping("/on")
    public void on(@RequestBody Device device, Authentication auth) { push.subscribe(me(auth), device.endpoint(), device.keys() == null ? null : device.keys().p256dh(), device.keys() == null ? null : device.keys().auth()); }

    @PostMapping("/off")
    public void off(@RequestBody Device device, Authentication auth) { push.unsubscribe(me(auth), device.endpoint()); }

    private Long me(Authentication auth) { return users.findByPhone(auth.getName()).orElseThrow().getId(); }
}
