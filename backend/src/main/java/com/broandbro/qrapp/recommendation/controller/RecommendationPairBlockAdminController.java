package com.broandbro.qrapp.recommendation.controller;
import com.broandbro.qrapp.recommendation.service.RecommendationPairBlockService;
import com.broandbro.qrapp.recommendation.service.RecommendationPairBlockService.Block;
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
import java.util.List;

@RestController
@RequestMapping("/api/admin/growth/recommendation-blocks")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPER_USER')")
public class RecommendationPairBlockAdminController {
    private final RecommendationPairBlockService blocks;
    private final LocationRepository locations;
    private final LocationAccessService access;
    private final UserService users;
    public record PairRequest(Long sourceItemId,Long targetItemId){}
    @GetMapping
    public List<Block> list(@RequestParam Long locationId,Authentication auth){
        requireLocation(locationId,auth);return blocks.list(locationId);
    }
    @PostMapping
    public Block block(@RequestParam Long locationId,@RequestBody PairRequest pair,Authentication auth){
        requireLocation(locationId,auth);
        if(pair==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_pair");
        try{return blocks.block(locationId,pair.sourceItemId(),pair.targetItemId());}
        catch(IllegalArgumentException e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_pair");}
    }
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unblock(@RequestParam Long locationId,@RequestParam Long sourceItemId,@RequestParam Long targetItemId,Authentication auth){
        requireLocation(locationId,auth);blocks.unblock(locationId,sourceItemId,targetItemId);
    }
    private void requireLocation(Long locationId,Authentication auth){
        if(locationId==null||auth==null)throw new AccessDeniedException("location_access_denied");
        var user=users.findByPhone(auth.getName()).orElseThrow(()->new AccessDeniedException("location_access_denied"));
        locations.findById(locationId).filter(l->Boolean.TRUE.equals(l.getActive())).orElseThrow(()->new AccessDeniedException("location_not_found_or_inactive"));
        access.requireLocationAccess(user,locationId);
    }
}
