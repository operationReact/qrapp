package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.service.WallService;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class WallController {
    private final WallService wall;

    private static String phone(Principal principal) { return principal == null ? null : principal.getName(); }

    @GetMapping("/api/wall/posts")
    public Map<String, Object> feed(@RequestParam(required = false) Long locationId, @RequestParam(required = false) String type,
                                    @RequestParam(defaultValue = "0") int page, Principal principal) {
        return wall.feed(locationId, type, page, phone(principal));
    }
    @GetMapping("/api/wall/posts/{id}")
    public Map<String, Object> post(@PathVariable Long id, Principal principal) { return wall.post(id, phone(principal)); }

    @PutMapping("/api/wall/posts/{id}/love")
    public Map<String, Object> love(@PathVariable Long id, Principal principal) { return wall.love(id, principal.getName(), true); }
    @DeleteMapping("/api/wall/posts/{id}/love")
    public Map<String, Object> unlove(@PathVariable Long id, Principal principal) { return wall.love(id, principal.getName(), false); }

    public record Seen(List<Long> ids, boolean booking) {}
    @PostMapping("/api/wall/seen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void seen(@RequestBody Seen seen, Principal principal) { wall.seen(seen.ids(), seen.booking(), principal.getName()); }

    /** What a customer can pick on the party page, and what a host earns when their post brings a party. */
    @GetMapping("/api/wall/party-menus")
    public Map<String, Object> menus() { return Map.of("menus", wall.menus(false), "reward", wall.reward()); }

    /** How a post is doing, for the team that looks after the wall. */
    @GetMapping("/api/admin/hall-of-happiness/stats")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPERUSER', 'MANAGER')")
    public List<Map<String, Object>> stats(@RequestParam List<Long> ids) { return wall.stats(ids); }

    public record Reward(BigDecimal amount) {}

    @GetMapping("/api/admin/wall/menus") @PreAuthorize("hasRole('SUPER_ADMIN')")
    public Map<String, Object> allMenus() { return Map.of("menus", wall.menus(true), "reward", wall.reward()); }
    @PutMapping("/api/admin/wall/menus") @PreAuthorize("hasRole('SUPER_ADMIN')")
    public List<Map<String, Object>> saveMenu(@RequestBody WallService.Menu menu, Principal principal) { return wall.saveMenu(menu, principal.getName()); }
    @DeleteMapping("/api/admin/wall/menus/{id}") @PreAuthorize("hasRole('SUPER_ADMIN')")
    public List<Map<String, Object>> deleteMenu(@PathVariable Long id) { return wall.deleteMenu(id); }
    @PutMapping("/api/admin/wall/reward") @PreAuthorize("hasRole('SUPER_ADMIN')")
    public Reward setReward(@RequestBody Reward reward) { return new Reward(wall.setReward(reward.amount())); }
    @GetMapping("/api/admin/wall/results") @PreAuthorize("hasRole('SUPER_ADMIN')")
    public Map<String, Object> results(@RequestParam LocalDate from, @RequestParam LocalDate to) { return wall.results(from, to); }
    @PostMapping("/api/admin/wall/rewards/{partyOrderId}/pay") @PreAuthorize("hasRole('SUPER_ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void pay(@PathVariable Long partyOrderId, Principal principal) { wall.payReward(partyOrderId, principal.getName()); }
}
