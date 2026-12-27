package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.expensebill.BillReader;
import com.broandbro.qrapp.expensebill.ExpenseBillService;
import com.broandbro.qrapp.expensebill.ExpenseBillService.Approval;
import com.broandbro.qrapp.expensebill.ExpenseHistoryService;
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
 private ExpenseHistoryService history;
 private LocationOperatingExpenseController ledger;
 private Authentication admin,stranger;
 private final LocalDate day=BusinessTime.today();

 @BeforeEach void billSchema() throws Exception {
  db.execute("ALTER TABLE users ADD COLUMN phone TEXT, ADD COLUMN active BOOLEAN, ADD COLUMN must_change_password BOOLEAN, ADD COLUMN role TEXT, ADD COLUMN is_super_user BOOLEAN");
  db.execute("CREATE TABLE user_location_access(user_id BIGINT,location_id BIGINT,role TEXT,active BOOLEAN)");
  migrate("V183__food_court_operating_expenses.sql");migrate("V193__expense_bills.sql");
  db.execute("INSERT INTO users VALUES(1,'admin',true,false,'ADMIN',false),(2,'stranger',true,false,'ADMIN',false)");
  db.execute("INSERT INTO user_location_access VALUES(1,1,'ADMIN',true),(2,2,'ADMIN',true)");
  // A bill read before items had their own rows.
  db.update("INSERT INTO expense_bill(location_id,status,file_name,content_type,file_bytes,file_hash,uploaded_by,line_items) VALUES(2,'REVIEW','old.jpg','image/jpeg','x',repeat('a',64),1,?)",
   "[{\"name\":\"Oranges\",\"quantity\":\"2 dozens\",\"amount\":22.0},{\"name\":\"Tea\",\"quantity\":null,\"amount\":null},{\"name\":\"Cheeses\",\"quantity\":\"500 g\",\"amount\":32.5}]");
  migrate("V194__expense_bill_items.sql");migrate("V195__expense_item_weights_per_kg.sql");migrate("V212__mrp_stock_bills.sql");
  bills=new ExpenseBillService(db,new DataSourceTransactionManager(db.getDataSource()),reader);
  ledger=new LocationOperatingExpenseController(db);
  history=new ExpenseHistoryService(db,new DataSourceTransactionManager(db.getDataSource()));
  admin=user("admin");stranger=user("stranger");
 }
 private void migrate(String file) throws Exception {
  try(var in=new ClassPathResource("db/migration/"+file).getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
 }
 private Authentication user(String phone){var a=mock(Authentication.class);when(a.getName()).thenReturn(phone);return a;}
 private byte[] photo(int n){return new byte[]{(byte)0xFF,(byte)0xD8,(byte)0xFF,(byte)n};}
 private BillReader.Draft draft(String number){
  return new BillReader.Draft(true,"Sri Balaji Traders",null,number,day,"INGREDIENTS",new BigDecimal("1240.00"),null,"Rice and oil",List.of(item("Apples","2","kg","35","70"),item("Rice","1","bag","1170","1170")),List.of());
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
 private Approval approval(){return approval(day,null);}
 private Approval approval(LocalDate date,List<BillReader.Item> items){return new Approval(date,"INGREDIENTS",new BigDecimal("1250.00"),"Sri Balaji Traders","104","Rice and oil",items);}
 private BillReader.Item item(String name,String quantity,String unit,String rate,String amount){return new BillReader.Item(name,new BigDecimal(quantity),unit,new BigDecimal(rate),new BigDecimal(amount));}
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
 @Test void gstOnPackedStockIsClaimedOnlyWhenConfirmed() throws Exception {
  when(reader.read(any(),anyString())).thenReturn(draft("1"),draft("2"),draft("3"));
  Long first=upload(1);settled(first);
  status(400,()->bills.approve(admin,1L,first,stock(null,true)));
  status(400,()->bills.approve(admin,1L,first,stock("816.00",true)));
  bills.approve(admin,1L,first,stock("233.14",true));
  assertEquals(0,new BigDecimal("233.14").compareTo(db.queryForObject("SELECT tax_amount FROM expense_bill WHERE id=? AND gst_credit AND operator_id IS NULL",BigDecimal.class,first)));
  Long second=upload(2);settled(second);
  bills.approve(admin,1L,second,stock("233.14",false));
  assertEquals(false,db.queryForObject("SELECT gst_credit FROM expense_bill WHERE id=?",Boolean.class,second));
  // GST on ingredients is never claimed: restaurant food at 5% has no credit.
  Long third=upload(3);settled(third);
  bills.approve(admin,1L,third,new Approval(day,"INGREDIENTS",new BigDecimal("816.00"),"Metro","1",null,null,new BigDecimal("233.14"),true));
  assertEquals(false,db.queryForObject("SELECT gst_credit FROM expense_bill WHERE id=?",Boolean.class,third));
 }
 @Test void ourStockAtAnOperatorsCounterIsOurExpense() throws Exception {
  agreement(1,7,10);db.execute("UPDATE location_operating_model_revision SET mrp_seller='COMPANY',mrp_commission=5");
  db.execute("INSERT INTO food_court_operator_user(user_id,operator_id,created_by) VALUES(1,1,'test')");
  db.execute("INSERT INTO users VALUES(3,'boss',true,false,'SUPER_ADMIN',false)");var boss=user("boss");
  when(reader.read(any(),anyString())).thenReturn(draft("1"));
  Long id=upload(1);settled(id);
  status(403,()->bills.approve(admin,1L,id,stock("233.14",true)));
  assertEquals(true,bills.approve(boss,1L,id,stock("233.14",true)).get("companyStock"));
  assertEquals(0,BigDecimal.ZERO.compareTo(total()));
  assertEquals(1,db.queryForObject("SELECT count(*) FROM food_court_operating_expense WHERE operator_id IS NULL AND category='MRP_STOCK'",Integer.class));
 }
 private Approval stock(String tax,boolean credit){return new Approval(day,"MRP_STOCK",new BigDecimal("816.00"),"Metro","1","Cola",null,tax==null?null:new BigDecimal(tax),credit);}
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
 @Test void itemsOfEarlierBillsBecomeRows(){
  var rows=db.queryForList("SELECT name,name_key,quantity,unit,rate,amount FROM expense_bill_item ORDER BY position");
  assertEquals(3,rows.size());
  assertEquals("kg",rows.get(2).get("unit"));assertEquals(0,new BigDecimal("65").compareTo((BigDecimal)rows.get(2).get("rate")));
  assertEquals("orange",rows.get(0).get("name_key"));assertEquals("dozen",rows.get(0).get("unit"));
  assertEquals(0,new BigDecimal("11").compareTo((BigDecimal)rows.get(0).get("rate")));
  assertNull(rows.get(1).get("quantity"));
 }
 @Test void approvedItemsCanBeSearchedAndPricesCompared() throws Exception {
  when(reader.read(any(),anyString())).thenReturn(draft("1"),draft("2"));
  Long first=upload(1);assertEquals(2,((com.fasterxml.jackson.databind.JsonNode)settled(first).get("items")).size());
  assertTrue(history.items(admin,1L,day,day).isEmpty());
  bills.approve(admin,1L,first,approval(day.minusDays(3),null));
  Long second=upload(2);settled(second);
  status(400,()->bills.approve(admin,1L,second,approval(day,List.of(new BillReader.Item(" ",null,null,null,null)))));
  bills.approve(admin,1L,second,approval(day,List.of(item("apple","3","Kgs","40","120"))));
  var items=history.items(admin,1L,day.minusDays(5),day);
  var apple=items.stream().filter(i->"apple".equals(i.get("key"))).findFirst().orElseThrow();
  assertEquals(0,new BigDecimal("190").compareTo((BigDecimal)apple.get("total")));
  assertEquals(0,new BigDecimal("40").compareTo((BigDecimal)apple.get("lastRate")));
  assertEquals(0,new BigDecimal("35").compareTo((BigDecimal)apple.get("previousRate")));
  assertEquals(2,history.purchases(admin,1L,"apple").size());
  // Search covers all dates and looks inside bills.
  assertEquals(2,((List<?>)history.expenses(admin,1L,day,day,"appl",null,0).get("expenses")).size());
  assertEquals(1,((List<?>)history.expenses(admin,1L,day,day,null,"INGREDIENTS",0).get("expenses")).size());
  assertEquals(0,((List<?>)history.expenses(admin,1L,day,day,null,"RENT",0).get("expenses")).size());
  assertEquals(0,new BigDecimal("2500").compareTo((BigDecimal)history.suppliers(admin,1L,day.minusDays(5),day).get(0).get("total")));
  assertEquals("Sri Balaji Traders",history.bill(admin,1L,second).get("vendorName"));
  status(403,()->history.items(stranger,1L,day,day));status(404,()->history.bill(stranger,2L,second));
  assertTrue(history.purchases(stranger,2L,"apple").isEmpty());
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
  status(400,()->bills.approve(admin,1L,typed,new Approval(day,"INGREDIENTS",null,"A",null,null,null)));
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
