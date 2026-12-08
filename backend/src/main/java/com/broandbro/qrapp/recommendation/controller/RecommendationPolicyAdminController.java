package com.broandbro.qrapp.recommendation.controller;

import com.broandbro.qrapp.recommendation.service.RecommendationPolicyService;
import com.broandbro.qrapp.recommendation.service.RecommendationPolicyService.Mode;
import com.broandbro.qrapp.recommendation.service.RecommendationPolicyService.Policy;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/growth/recommendation-policy")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPER_USER')")
public class RecommendationPolicyAdminController {
    private final RecommendationPolicyService policies;
    private final LocationRepository locations;
    private final LocationAccessService access;
    private final UserService users;
    public record UpdatePolicy(Mode mode){}
    public record UpdateEnabled(Boolean enabled){}
    @GetMapping
    public Policy get(@RequestParam Long locationId,Authentication auth){
        requireLocation(locationId,auth);
        return policies.get(locationId);
    }
    @PutMapping
    public Policy set(@RequestParam Long locationId,@RequestBody UpdatePolicy body,Authentication auth){
        requireLocation(locationId,auth);
        if(body==null||body.mode()==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"mode_required");
        return policies.set(locationId,body.mode());
    }
    @PatchMapping("/enabled")
    public Policy setEnabled(@RequestParam Long locationId,@RequestBody UpdateEnabled body,Authentication auth){
        requireLocation(locationId,auth);
        if(body==null||body.enabled()==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"enabled_required");
        return policies.setEnabled(locationId,body.enabled());
    }
    private void requireLocation(Long locationId,Authentication auth){
        if(locationId==null||auth==null)throw new AccessDeniedException("location_access_denied");
        var user=users.findByPhone(auth.getName()).orElseThrow(()->new AccessDeniedException("location_access_denied"));
        locations.findById(locationId).filter(l->Boolean.TRUE.equals(l.getActive()))
                .orElseThrow(()->new AccessDeniedException("location_not_found_or_inactive"));
        access.requireLocationAccess(user,locationId);
    }
}
