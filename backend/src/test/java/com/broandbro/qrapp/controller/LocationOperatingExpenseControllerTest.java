package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class LocationOperatingExpenseControllerTest {
 @Test void contributionSubtractsCostCommissionsAndOverheadExactlyOnce(){
  assertEquals(new BigDecimal("370.00"),LocationOperatingExpenseController.contribution(new BigDecimal("1000.00"),new BigDecimal("400.00"),new BigDecimal("100.00"),new BigDecimal("50.00"),new BigDecimal("80.00")));
  assertEquals(new BigDecimal("-30.00"),LocationOperatingExpenseController.contribution(new BigDecimal("100.00"),new BigDecimal("80.00"),new BigDecimal("10.00"),new BigDecimal("10.00"),new BigDecimal("30.00")));
 }
 @Test void invalidExpenseAmountsAndDatesAreRejected(){
  var today=com.broandbro.qrapp.time.BusinessTime.today();
  var valid=new LocationOperatingExpenseController.ExpenseRequest(today,"RENT",new BigDecimal("500.00"),"Monthly rent");
  assertDoesNotThrow(()->LocationOperatingExpenseController.validateExpense(valid));
  for(String amount:List.of("0","-1","0.001","1000000000000.00"))
   assertThrows(ResponseStatusException.class,()->LocationOperatingExpenseController.validateExpense(new LocationOperatingExpenseController.ExpenseRequest(today,"RENT",new BigDecimal(amount),"Rent")));
  assertThrows(ResponseStatusException.class,()->LocationOperatingExpenseController.validateExpense(new LocationOperatingExpenseController.ExpenseRequest(today.plusDays(1),"RENT",BigDecimal.ONE,"Rent")));
  assertThrows(ResponseStatusException.class,()->LocationOperatingExpenseController.validateRange(today,today.plusDays(367)));
 }
 @Test void inactiveLocationDeniesAllLedgerAccess(){
  var jdbc=mock(JdbcTemplate.class);var auth=mock(Authentication.class);
  when(jdbc.queryForList(anyString(),eq(9L))).thenReturn(List.of());
  var c=new LocationOperatingExpenseController(jdbc);
  var today=LocalDate.of(2026,12,1);
  assertEquals(403,assertThrows(ResponseStatusException.class,()->c.list(auth,9L,today,today)).getStatusCode().value());
  verify(jdbc).queryForList(anyString(),eq(9L));
  verifyNoMoreInteractions(jdbc);
 }
 @Test void activeLocationWithoutGrantCannotReadExpenses(){
  var jdbc=mock(JdbcTemplate.class);var auth=mock(Authentication.class);
  when(auth.getName()).thenReturn("test-admin");
  when(jdbc.queryForList(anyString(),eq(9L))).thenReturn(List.of(Map.of("id",9L)));
  when(jdbc.query(anyString(),any(org.springframework.jdbc.core.RowMapper.class),eq(9L),eq("test-admin"))).thenReturn(List.of());
  var c=new LocationOperatingExpenseController(jdbc);var today=LocalDate.of(2026,12,1);
  assertEquals(403,assertThrows(ResponseStatusException.class,()->c.list(auth,9L,today,today)).getStatusCode().value());
  verify(jdbc).query(argThat(sql->sql.contains("g.role='ADMIN'")&&sql.contains("g.active")&&sql.contains("m.active")&&sql.contains("m.operator_id=r.operator_id")),any(org.springframework.jdbc.core.RowMapper.class),eq(9L),eq("test-admin"));
 }

 @Test void reviewedProfitUsesAllActualExpenseCategoriesOnce(){
  var date=LocalDate.of(2026,12,1);
  var r=new LocationOperatingExpenseController.CloseRequest(date,date,new BigDecimal("1000.00"),new BigDecimal("300.00"),new BigDecimal("20.00"),new BigDecimal("100.00"),new BigDecimal("10.00"),new BigDecimal("200.00"),new BigDecimal("-5.00"),"test",true);
  assertEquals(new BigDecimal("375.00"),LocationOperatingExpenseController.closeProfit(r));
 }
}
