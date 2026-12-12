package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.dto.CreateUserRequest;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.otp.PhoneNumberNormalizer;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.nio.charset.StandardCharsets;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/location-staff")
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN','SUPERUSER')")
@Transactional
public class LocationAdminStaffController {
 private final JdbcTemplate jdbc;
 private final UserService users;
 public LocationAdminStaffController(JdbcTemplate jdbc,UserService users){this.jdbc=jdbc;this.users=users;}
 private record Scope(long actorId,Long operatorId){}
 private Scope scope(Authentication auth,Long locationId){
  if(auth==null||locationId==null||jdbc.queryForList("SELECT id FROM locations WHERE id=? AND is_active FOR UPDATE",locationId).isEmpty())throw denied();
  var rows=jdbc.query("""
    SELECT u.id,r.operator_id FROM users u JOIN locations l ON l.id=? AND l.is_active
    LEFT JOIN LATERAL (SELECT operator_id FROM location_operating_model_revision WHERE location_id=l.id ORDER BY id DESC LIMIT 1) r ON true
    WHERE u.phone=? AND u.active AND NOT u.must_change_password AND
      (u.role='SUPER_ADMIN' OR u.is_super_user OR
       (u.role='ADMIN' AND EXISTS(SELECT 1 FROM user_location_access g WHERE g.user_id=u.id AND g.location_id=l.id AND g.active AND g.role='ADMIN')
        AND (r.operator_id IS NULL OR EXISTS(SELECT 1 FROM food_court_operator_user m WHERE m.user_id=u.id AND m.operator_id=r.operator_id AND m.active))))
    """,(rs,n)->new Scope(rs.getLong("id"),rs.getObject("operator_id",Long.class)),locationId,auth.getName());
  if(rows.size()!=1)throw denied();
  return rows.get(0);
 }
 private static ResponseStatusException denied(){return new ResponseStatusException(HttpStatus.FORBIDDEN,"staff_access_denied");}
 static boolean allowedRole(UserRole role){return role==UserRole.MANAGER||role==UserRole.KITCHEN_STAFF;}
 static boolean validPassword(String value){return value!=null&&value.equals(value.trim())&&value.length()>=12&&value.getBytes(StandardCharsets.UTF_8).length<=72;}
 // Only staff provisioned by this module, with no other active location or business privileges.
 private static final String OWNED="""
    FROM location_admin_staff s JOIN users u ON u.id=s.user_id
    JOIN user_location_access g ON g.user_id=u.id AND g.location_id=s.location_id AND g.role=u.role
    WHERE s.location_id=? AND s.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
      AND u.role IN ('MANAGER','KITCHEN_STAFF') AND NOT u.is_super_user AND NOT u.is_admin
      AND NOT EXISTS(SELECT 1 FROM user_location_access other WHERE other.user_id=u.id AND other.location_id<>s.location_id AND other.active)
      AND NOT EXISTS(SELECT 1 FROM food_court_operator_user m WHERE m.user_id=u.id AND m.active)
    """;
 @GetMapping
 public List<Map<String,Object>> list(Authentication auth,@RequestParam Long locationId){
  Scope s=scope(auth,locationId);
  return jdbc.queryForList("SELECT u.id,u.name,u.phone,u.role,(u.active AND g.active) AS active "+OWNED+" ORDER BY u.name,u.id LIMIT 500",locationId,s.operatorId());
 }
 @PostMapping
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> create(Authentication auth,@RequestParam Long locationId,@Valid @RequestBody CreateUserRequest request){
  Scope s=scope(auth,locationId);
  if(!locationId.equals(request.getLocationId())||!allowedRole(request.getRole())||!validPassword(request.getPassword())||request.getName().trim().length()>120)
   throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_staff_request");
  String phone;
  try{phone=PhoneNumberNormalizer.normalize(request.getPhone());}catch(RuntimeException e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_phone");}
  if(!jdbc.queryForList("SELECT id FROM users WHERE phone IN (?,?)",phone,phone.substring(3)).isEmpty())
   throw new ResponseStatusException(HttpStatus.CONFLICT,"phone_taken");
  var created=users.createInternalUser(request);
  jdbc.update("INSERT INTO location_admin_staff(user_id,location_id,operator_id,created_by) VALUES(?,?,?,?)",created.getId(),locationId,s.operatorId(),s.actorId());
  audit(created.getId(),s,"CREATED");
  return Map.of("id",created.getId());
 }
 private void requireTarget(Scope s,Long locationId,Long id){
  if(id==null||id.equals(s.actorId())||jdbc.queryForList("SELECT u.id "+OWNED+" AND u.id=? FOR UPDATE OF u,g,s",locationId,s.operatorId(),id).size()!=1)throw denied();
 }
 private void audit(Long id,Scope s,String action){
  jdbc.update("INSERT INTO location_admin_staff_audit(user_id,actor_id,action) VALUES(?,?,?)",id,s.actorId(),action);
  jdbc.update("UPDATE location_admin_staff SET updated_at=now(),updated_by=? WHERE user_id=?",s.actorId(),id);
 }
 public record StatusRequest(Boolean active){}
 @PatchMapping("/{id}/status")
 @ResponseStatus(HttpStatus.NO_CONTENT)
 public void status(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestBody StatusRequest request){
  Scope s=scope(auth,locationId);requireTarget(s,locationId,id);
  if(request==null||request.active()==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"active_required");
  // Revoke current tokens through the existing service's cache-aware invalidation path.
  users.setDelegatedStaffActive(id,request.active(),locationId);
  audit(id,s,request.active()?"ACTIVATED":"DEACTIVATED");
 }
 public record PasswordRequest(String password){}
 @PostMapping("/{id}/password")
 @ResponseStatus(HttpStatus.NO_CONTENT)
 public void password(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestBody PasswordRequest request){
  Scope s=scope(auth,locationId);requireTarget(s,locationId,id);
  if(request==null||!validPassword(request.password()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_password");
  users.resetPasswordByAdmin(id,request.password());audit(id,s,"PASSWORD_RESET");
 }
}
