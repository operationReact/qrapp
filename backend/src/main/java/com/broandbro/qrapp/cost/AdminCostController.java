package com.broandbro.qrapp.cost;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.Map;
@RestController
@RequestMapping("/admin/cost-center")
@PreAuthorize("hasAnyRole('SUPER_ADMIN','SUPERUSER')")
@RequiredArgsConstructor
public class AdminCostController {
 private final LocationAccessService access; private final UserService users; private final AdminCostService costs;
 @GetMapping public Map<String,Object> summary(@RequestParam(required=false) Long locationId,@RequestParam(defaultValue="month") String period,Principal principal){
  var user=users.findByPhone(principal.getName()).orElseThrow();
  access.requireSuperAdmin(user);
  if(locationId!=null)access.requireLocationAccess(user,locationId);
  return costs.summary(locationId,period);
 }
}
