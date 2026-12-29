package com.broandbro.qrapp.combo.controller;
import com.broandbro.qrapp.combo.dto.CuratedComboDtos.*;
import com.broandbro.qrapp.combo.service.CuratedComboAdminService;
import com.broandbro.qrapp.service.*;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.List;
@RestController
@RequestMapping("/api/admin/curated-combos")
@PreAuthorize("hasRole('SUPER_ADMIN')") // A combo is made of selling prices.
@RequiredArgsConstructor
public class CuratedComboAdminController {
    private final CuratedComboAdminService service;
    private final UserService users;
    private final LocationAccessService access;
    @GetMapping public List<Response> list(@RequestParam Long locationId,Authentication auth){authorize(locationId,auth);return service.list(locationId);}
    @PostMapping @ResponseStatus(HttpStatus.CREATED)
    public Response create(@RequestParam Long locationId,@Valid @RequestBody SaveRequest request,Authentication auth){authorize(locationId,auth);return service.save(null,locationId,request,auth.getName());}
    @PutMapping("/{id}") public Response update(@PathVariable Long id,@RequestParam Long locationId,@Valid @RequestBody SaveRequest request,Authentication auth){authorize(locationId,auth);return service.save(id,locationId,request,auth.getName());}
    @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id,@RequestParam Long locationId,@RequestParam Long version,Authentication auth){authorize(locationId,auth);service.delete(id,locationId,version,auth.getName());}
    private void authorize(Long locationId,Authentication auth){
        if(auth==null||auth.getName()==null)throw new AccessDeniedException("authentication_required");
        var user=users.findByPhone(auth.getName()).orElseThrow(()->new AccessDeniedException("authentication_required"));
        access.requireLocationAccess(user,locationId);access.requireNonKitchenAdmin(user,locationId);
    }
}
