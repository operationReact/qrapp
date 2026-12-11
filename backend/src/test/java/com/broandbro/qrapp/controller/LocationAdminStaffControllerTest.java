package com.broandbro.qrapp.controller;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.service.UserService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class LocationAdminStaffControllerTest {
 @Test void rolesCannotEscalate(){
  for(UserRole role:UserRole.values())
   assertEquals(role==UserRole.MANAGER||role==UserRole.KITCHEN_STAFF,LocationAdminStaffController.allowedRole(role));
  assertFalse(LocationAdminStaffController.allowedRole(null));
 }
 @Test void passwordsMustFitBcryptAndHaveMinimumLength(){
  assertFalse(LocationAdminStaffController.validPassword("short"));
  assertFalse(LocationAdminStaffController.validPassword("a".repeat(73)));
  assertTrue(LocationAdminStaffController.validPassword("Valid-Test-Only-123"));
 }
 @Test void unassignedAdminCannotListOrMutateStaff(){
  var jdbc=mock(JdbcTemplate.class);var users=mock(UserService.class);var auth=mock(Authentication.class);
  when(auth.getName()).thenReturn("fixture");
  when(jdbc.queryForList(anyString(),eq(99L))).thenReturn(List.of(Map.of("id",99L)));
  when(jdbc.query(anyString(),any(RowMapper.class),eq(99L),eq("fixture"))).thenReturn(List.of());
  var controller=new LocationAdminStaffController(jdbc,users);
  assertEquals(403,assertThrows(ResponseStatusException.class,()->controller.list(auth,99L)).getStatusCode().value());
  assertEquals(403,assertThrows(ResponseStatusException.class,()->controller.status(auth,99L,12L,new LocationAdminStaffController.StatusRequest(false))).getStatusCode().value());
  assertEquals(403,assertThrows(ResponseStatusException.class,()->controller.password(auth,99L,12L,new LocationAdminStaffController.PasswordRequest("Valid-Test-Only-123"))).getStatusCode().value());
  verifyNoInteractions(users);
 }
}
