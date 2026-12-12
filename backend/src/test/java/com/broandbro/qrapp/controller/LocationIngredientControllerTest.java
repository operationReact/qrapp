package com.broandbro.qrapp.controller;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
class LocationIngredientControllerTest {
 @Test void weightedPurchaseCostUsesRemainingStock(){
  assertEquals(new BigDecimal("120.000000"),LocationIngredientController.weighted(new BigDecimal("10"),new BigDecimal("100"),new BigDecimal("5"),new BigDecimal("160")));
 }
 @Test void decimalQuantitiesAreBounded(){
  assertTrue(LocationIngredientController.quantity(new BigDecimal("0.125")));
  assertFalse(LocationIngredientController.quantity(new BigDecimal("-1")));
  assertFalse(LocationIngredientController.quantity(new BigDecimal("0.0001")));
 }
 @Test void forbiddenLocationCannotReadOrDeduct(){
  var db=mock(JdbcTemplate.class);var auth=mock(Authentication.class);
  when(db.queryForList(anyString(),eq(99L))).thenReturn(List.of());
  var c=new LocationIngredientController(db);
  assertEquals(403,assertThrows(ResponseStatusException.class,()->c.list(auth,99L)).getStatusCode().value());
  assertEquals(403,assertThrows(ResponseStatusException.class,()->c.consume(auth,99L,1L)).getStatusCode().value());
  verify(db,never()).update(anyString(),any(Object[].class));
 }
}
