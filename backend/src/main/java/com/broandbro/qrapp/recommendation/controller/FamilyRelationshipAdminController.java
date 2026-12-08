package com.broandbro.qrapp.recommendation.controller;

import com.broandbro.qrapp.recommendation.service.FamilyRelationshipService;
import com.broandbro.qrapp.recommendation.service.FamilyRelationshipService.*;
import com.broandbro.qrapp.recommendation.service.FoodRelationshipPolicy.Family;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/growth/family-relationships")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPER_USER')")
public class FamilyRelationshipAdminController {
    private final FamilyRelationshipService relationships;
    private final LocationRepository locations;
    private final LocationAccessService access;
    private final UserService users;
    public record Update(Family from,Family to,Decision decision){}
    @GetMapping
    public Catalogue list(@RequestParam Long locationId,Authentication auth){
        requireLocation(locationId,auth);return relationships.catalogue(locationId);
    }
    @PutMapping
    public View set(@RequestParam Long locationId,@RequestBody Update body,Authentication auth){
        requireLocation(locationId,auth);
        if(body==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"relationship_required");
        try{return relationships.set(locationId,body.from(),body.to(),body.decision());}
        catch(IllegalArgumentException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_family_relationship");}
    }
    private void requireLocation(Long locationId,Authentication auth){
        if(locationId==null||auth==null)throw new AccessDeniedException("location_access_denied");
        var user=users.findByPhone(auth.getName()).orElseThrow(()->new AccessDeniedException("location_access_denied"));
        locations.findById(locationId).filter(l->Boolean.TRUE.equals(l.getActive())).orElseThrow(()->new AccessDeniedException("location_not_found_or_inactive"));
        access.requireLocationAccess(user,locationId);
    }
}
