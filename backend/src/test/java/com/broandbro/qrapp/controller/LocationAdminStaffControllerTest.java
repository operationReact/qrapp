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

 @Test void draftPayRequiresReviewForUnmarkedAndWeeklyOff(){
  var rate=new java.math.BigDecimal("501.25");
  assertEquals(rate,LocationAdminStaffController.estimatedPay("PRESENT",rate));
  assertEquals(rate,LocationAdminStaffController.estimatedPay("PAID_LEAVE",rate));
  assertEquals(new java.math.BigDecimal("250.63"),LocationAdminStaffController.estimatedPay("HALF_DAY",rate));
  assertEquals(java.math.BigDecimal.ZERO,LocationAdminStaffController.estimatedPay("UNPAID_LEAVE",rate));
  assertNull(LocationAdminStaffController.estimatedPay("WEEKLY_OFF",rate));
  assertNull(LocationAdminStaffController.estimatedPay("UNMARKED",rate));
  assertNull(LocationAdminStaffController.estimatedPay("PRESENT",null));
 }
 @Test void attendanceCannotBeMarkedForFutureShift(){
  var tomorrow=com.broandbro.qrapp.time.BusinessTime.today().plusDays(1);
  var start=java.time.LocalTime.of(9,0);var end=java.time.LocalTime.of(17,0);
  assertDoesNotThrow(()->LocationAdminStaffController.validateWorkday(new LocationAdminStaffController.WorkdayRequest(tomorrow,start,end,"UNMARKED",null,null)));
  assertThrows(ResponseStatusException.class,()->LocationAdminStaffController.validateWorkday(new LocationAdminStaffController.WorkdayRequest(tomorrow,start,end,"PRESENT",null,null)));
  assertThrows(ResponseStatusException.class,()->LocationAdminStaffController.validateWorkday(new LocationAdminStaffController.WorkdayRequest(tomorrow,end,start,"UNMARKED",null,null)));
 }
 @Test void unassignedAdminCannotReadAttendanceOrPayroll(){
  var jdbc=mock(JdbcTemplate.class);var users=mock(UserService.class);var auth=mock(Authentication.class);
  when(jdbc.queryForList(anyString(),eq(99L))).thenReturn(List.of());
  var controller=new LocationAdminStaffController(jdbc,users);
  var today=com.broandbro.qrapp.time.BusinessTime.today();
  assertEquals(403,assertThrows(ResponseStatusException.class,()->controller.workdays(auth,99L,today,today)).getStatusCode().value());
  assertEquals(403,assertThrows(ResponseStatusException.class,()->controller.saveWorkday(auth,99L,12L,new LocationAdminStaffController.WorkdayRequest(today,null,null,"PRESENT",null,null))).getStatusCode().value());
  verifyNoInteractions(users);
 }

 @Test void overtimeIsComputedFromMinutesAndAgreedRate(){
  assertEquals(new java.math.BigDecimal("187.50"),LocationAdminStaffController.overtimePay(75,new java.math.BigDecimal("150.00")));
  assertEquals(new java.math.BigDecimal("0.00"),LocationAdminStaffController.overtimePay(0,new java.math.BigDecimal("150.00")));
 }

 @Test void configuredPoliciesProrateAndApplyExplicitDeductionBases(){
  var amount=new java.math.BigDecimal("26000.00");var days=new java.math.BigDecimal("13");var standard=new java.math.BigDecimal("26");
  assertEquals(new java.math.BigDecimal("13000.00"),LocationAdminStaffController.policyBase("MONTHLY",amount,days,standard));
  assertEquals(new java.math.BigDecimal("26000.00"),LocationAdminStaffController.policyBase("MONTHLY",amount,new java.math.BigDecimal("30"),standard));
  assertEquals(new java.math.BigDecimal("6500.00"),LocationAdminStaffController.policyBase("DAILY",new java.math.BigDecimal("500"),days,standard));
  assertEquals(new java.math.BigDecimal("1800.00"),LocationAdminStaffController.percentage(new java.math.BigDecimal("15000"),new java.math.BigDecimal("12")));
 }
}
