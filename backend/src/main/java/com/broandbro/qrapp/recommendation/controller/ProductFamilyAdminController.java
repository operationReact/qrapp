package com.broandbro.qrapp.recommendation.controller;

import com.broandbro.qrapp.recommendation.service.ProductFamilyService;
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
@RequestMapping("/api/admin/growth/product-families")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPER_USER')")
public class ProductFamilyAdminController {
    private final ProductFamilyService families;
    private final LocationRepository locations;
    private final LocationAccessService access;
    private final UserService users;
    public record UpdateFamily(Family family){}
    @GetMapping
    public ProductFamilyService.Catalogue list(@RequestParam Long locationId,Authentication auth){
        requireLocation(locationId,auth);return families.catalogue(locationId);
    }
    @PutMapping("/{itemId}")
    public ProductFamilyService.ProductFamily set(@RequestParam Long locationId,@PathVariable Long itemId,@RequestBody UpdateFamily body,Authentication auth){
        requireLocation(locationId,auth);
        if(body==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"family_required");
        try{return families.set(locationId,itemId,body.family());}
        catch(IllegalArgumentException e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_item");}
    }
    private void requireLocation(Long locationId,Authentication auth){
        if(locationId==null||auth==null)throw new AccessDeniedException("location_access_denied");
        var user=users.findByPhone(auth.getName()).orElseThrow(()->new AccessDeniedException("location_access_denied"));
        locations.findById(locationId).filter(l->Boolean.TRUE.equals(l.getActive())).orElseThrow(()->new AccessDeniedException("location_not_found_or_inactive"));
        access.requireLocationAccess(user,locationId);
    }
}
