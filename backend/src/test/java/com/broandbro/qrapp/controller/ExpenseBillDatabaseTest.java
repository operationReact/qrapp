package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.expensebill.BillReader;
import com.broandbro.qrapp.expensebill.ExpenseBillService;
import com.broandbro.qrapp.expensebill.ExpenseBillService.Approval;
import com.broandbro.qrapp.time.BusinessTime;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** The whole path on a real database: upload, read, review, approve, void. */
@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class ExpenseBillDatabaseTest extends OperatingModelDatabaseTest {
 private final BillReader reader=mock(BillReader.class);
 private ExpenseBillService bills;
 private LocationOperatingExpenseController ledger;
 private Authentication admin,stranger;
 private final LocalDate day=BusinessTime.today();

 @BeforeEach void billSchema() throws Exception {
  db.execute("ALTER TABLE users ADD COLUMN phone TEXT, ADD COLUMN active BOOLEAN, ADD COLUMN must_change_password BOOLEAN, ADD COLUMN role TEXT, ADD COLUMN is_super_user BOOLEAN");
  db.execute("CREATE TABLE user_location_access(user_id BIGINT,location_id BIGINT,role TEXT,active BOOLEAN)");
  for(String migration:List.of("V183__food_court_operating_expenses.sql","V193__expense_bills.sql")){
   try(var in=new ClassPathResource("db/migration/"+migration).getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
  }
  db.execute("INSERT INTO users VALUES(1,'admin',true,false,'ADMIN',false),(2,'stranger',true,false,'ADMIN',false)");
  db.execute("INSERT INTO user_location_access VALUES(1,1,'ADMIN',true),(2,2,'ADMIN',true)");
  bills=new ExpenseBillService(db,new DataSourceTransactionManager(db.getDataSource()),reader);
  ledger=new LocationOperatingExpenseController(db);
  admin=user("admin");stranger=user("stranger");
 }
 private Authentication user(String phone){var a=mock(Authentication.class);when(a.getName()).thenReturn(phone);return a;}
 private byte[] photo(int n){return new byte[]{(byte)0xFF,(byte)0xD8,(byte)0xFF,(byte)n};}
 private BillReader.Draft draft(String number){
  return new BillReader.Draft(true,"Sri Balaji Traders",null,number,day,"INGREDIENTS",new BigDecimal("1240.00"),null,"Rice and oil",List.of(new BillReader.Item("Rice","2",new BigDecimal("1240.00"))),List.of());
 }
 private Long upload(int n){return ((Number)bills.upload(admin,1L,"bill.jpg",photo(n)).get("id")).longValue();}
 private Map<String,Object> settled(Long id) throws Exception {
  for(int i=0;i<100;i++){
   var row=bills.open(admin,1L).stream().filter(b->id.equals(b.get("id"))).findFirst().orElseThrow();
   if(!"READING".equals(row.get("status")))return row;
   Thread.sleep(50);
  }
  return fail("bill was never read");
 }
 private Approval approval(){return new Approval(day,"INGREDIENTS",new BigDecimal("1250.00"),"Sri Balaji Traders","104","Rice and oil");}
 private BigDecimal total(){return (BigDecimal)ledger.list(admin,1L,day,day).get("total");}
 private void status(int code,org.junit.jupiter.api.function.Executable e){assertEquals(code,assertThrows(ResponseStatusException.class,e).getStatusCode().value());}

 @Test void aBillCountsOnlyAfterApprovalAndOnlyOnce() throws Exception {
  when(reader.read(any(),anyString())).thenReturn(draft("104"));
  Long id=upload(1);var bill=settled(id);
  assertEquals("REVIEW",bill.get("status"));assertEquals(day.toString(),bill.get("billDate"));assertEquals(List.of(),bill.get("warnings"));
  assertEquals(0,BigDecimal.ZERO.compareTo(total()));
  bills.approve(admin,1L,id,approval());
  assertEquals(0,new BigDecimal("1250.00").compareTo(total()));
  status(409,()->bills.approve(admin,1L,id,approval()));
  status(409,()->bills.upload(admin,1L,"again.jpg",photo(1)));
  assertTrue(bills.open(admin,1L).isEmpty());
  var expense=(Map<?,?>)((List<?>)ledger.list(admin,1L,day,day).get("expenses")).get(0);
  assertEquals(id,expense.get("billId"));assertEquals("Sri Balaji Traders · Rice and oil · Bill 104",expense.get("description"));
  ledger.cancel(admin,1L,((Number)expense.get("id")).longValue(),new LocationOperatingExpenseController.VoidRequest("wrong amount"));
  assertEquals(0,BigDecimal.ZERO.compareTo(total()));
  assertNotEquals(id,upload(1));
  assertArrayEquals(photo(1),bills.file(admin,1L,id).bytes());
 }
 @Test void otherLocationsAdminsCannotSeeOrChangeABill() throws Exception {
  when(reader.read(any(),anyString())).thenReturn(draft("104"));
  Long id=upload(1);settled(id);
  status(403,()->bills.open(stranger,1L));
  status(403,()->bills.upload(stranger,1L,"x.jpg",photo(2)));
  status(403,()->bills.file(stranger,1L,id));
  status(404,()->bills.file(stranger,2L,id));
  status(404,()->bills.approve(stranger,2L,id,approval()));
  status(404,()->bills.discard(stranger,2L,id));
 }
 @Test void aSecondPhotoOfTheSameBillIsFlagged() throws Exception {
  when(reader.read(any(),anyString())).thenReturn(draft("INV-104"),draft("inv 104"));
  settled(upload(1));
  assertTrue(settled(upload(2)).get("warnings").toString().contains("Possible duplicate"));
 }
 @Test void unreadableBillsCanBeTypedInReadAgainOrDiscarded() throws Exception {
  when(reader.read(any(),anyString())).thenThrow(new BillReader.ReadFailure("unreadable",false)).thenReturn(draft("7")).thenThrow(new BillReader.ReadFailure("ai_not_set_up",false));
  Long id=upload(1);
  assertEquals("unreadable",settled(id).get("readError"));
  bills.readAgain(admin,1L,id);
  assertEquals("REVIEW",settled(id).get("status"));
  bills.discard(admin,1L,id);
  status(409,()->bills.approve(admin,1L,id,approval()));
  Long typed=upload(2);assertEquals("FAILED",settled(typed).get("status"));
  status(400,()->bills.approve(admin,1L,typed,new Approval(day,"INGREDIENTS",null,"A",null,null)));
  bills.approve(admin,1L,typed,approval());
  assertEquals(0,new BigDecimal("1250.00").compareTo(total()));
 }
 @Test void passingProblemsAreRetriedThenHandedToAPerson() throws Exception {
  when(reader.read(any(),anyString())).thenThrow(new BillReader.ReadFailure("ai_unavailable",true));
  Long id=upload(1);
  for(int i=0;i<100&&!"FAILED".equals(db.queryForObject("SELECT status FROM expense_bill WHERE id=?",String.class,id));i++){
   db.update("UPDATE expense_bill SET next_read_at=now() WHERE id=? AND next_read_at<now()+interval '2 minutes'",id);
   bills.resume();Thread.sleep(50);
  }
  assertEquals("ai_unavailable",settled(id).get("readError"));
  verify(reader,times(3)).read(any(),anyString());
 }
}
