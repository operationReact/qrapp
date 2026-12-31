package com.broandbro.qrapp.accounting;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.Authentication;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;
import com.broandbro.qrapp.time.BusinessTime;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class OwnerAccountingDatabaseTest {
 private JdbcTemplate root,db;
 private String schema;
 private OwnerAccountingController api;
 private Authentication owner,staff;
 private final java.time.LocalDate day=BusinessTime.today();
 @BeforeEach void setup() throws Exception{
  var url=System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
  root=new JdbcTemplate(new DriverManagerDataSource(url,"postgres","queue_test"));
  schema="accounting_"+UUID.randomUUID().toString().replace("-","");
  root.execute("CREATE SCHEMA "+schema);
  db=new JdbcTemplate(new DriverManagerDataSource(url+(url.contains("?")?"&":"?")+"currentSchema="+schema,"postgres","queue_test"));
  db.execute("CREATE TABLE users(id bigint primary key,phone text,active boolean,must_change_password boolean,role text,is_super_user boolean)");
  db.execute("CREATE TABLE locations(id bigint primary key,name text)");
  db.execute("CREATE TABLE food_court_operator(id bigint primary key)");
  db.execute("CREATE TABLE invoice(id bigint primary key, order_id bigint, invoice_date date, taxable_amount numeric,total_tax numeric)");
  db.execute("CREATE TABLE operating_order_attribution(order_id bigint primary key,revision_id bigint)");
  db.execute("CREATE TABLE location_operating_model_revision(id bigint primary key,operating_model text)");
  db.execute("CREATE TABLE razorpay_settlement(id text primary key,created_at timestamptz,lines_complete boolean,status text)");
  db.execute("CREATE TABLE razorpay_settlement_line(settlement_id text,type text,amount numeric,credit numeric,tax numeric)");
  db.execute("CREATE TABLE location_staff_payroll_review(id bigint primary key,location_id bigint,operator_id bigint,user_id bigint,pay_month date,gross numeric,net numeric)");
  db.execute("CREATE TABLE location_financial_review(id bigint primary key,location_id bigint,operator_id bigint,period_from date,period_to date,net_sales numeric,profit numeric)");
  for(String file:List.of("V183__food_court_operating_expenses.sql","V193__expense_bills.sql","V234__owner_accounting.sql")){
   try(var in=new ClassPathResource("db/migration/"+file).getInputStream()){db.execute(new String(in.readAllBytes(), StandardCharsets.UTF_8));}
  }
  db.execute("INSERT INTO users VALUES(1,'owner',true,false,'SUPER_ADMIN',true),(2,'staff',true,false,'ADMIN',false)");
  db.execute("INSERT INTO locations VALUES(1,'Court')");
  db.execute("INSERT INTO food_court_operator VALUES(1)");
  db.update("INSERT INTO food_court_operating_expense(location_id,operator_id,expense_date,category,amount,description,created_by) VALUES(1,NULL,?,'RENT',100,'Company rent',1),(1,1,?,'RENT',200,'Operator rent',1)",day,day);
  db.execute("INSERT INTO location_operating_model_revision VALUES(1,'SELF_OPERATED'),(2,'OPERATOR_MANAGED')");
  db.execute("INSERT INTO operating_order_attribution VALUES(1,1),(2,2)");
  db.update("INSERT INTO invoice VALUES(1,1,?,100,5),(2,2,?,200,10)",day,day);
  db.execute("INSERT INTO razorpay_settlement VALUES('S1',now(),true,'processed'),('S2',now(),false,'processed')");
  db.execute("INSERT INTO razorpay_settlement_line VALUES('S1','payment',100,97.64,0.36),('S2','payment',200,0,0)");
  owner=mock(Authentication.class);when(owner.getName()).thenReturn("owner");staff=mock(Authentication.class);when(staff.getName()).thenReturn("staff");
  api=new OwnerAccountingController(db);
 }
 @AfterEach void cleanup(){if(root!=null&&schema!=null)root.execute("DROP SCHEMA "+schema+" CASCADE");}
 @Test void ownerSeesSeparateSourcesAndCannotDuplicateOrLoseEvidence() throws Exception{
  assertEquals(403,assertThrows(ResponseStatusException.class,()->api.overview(staff,day,day)).getStatusCode().value());
  var file=new MockMultipartFile("file","bill.pdf","application/pdf","%PDF-test".getBytes(StandardCharsets.UTF_8));
  long id=((Number)api.add(owner,day,"Vendor","INV-01","TECHNOLOGY",new BigDecimal("500.00"),"Hosting",true,file).get("id")).longValue();
  assertEquals(409,assertThrows(ResponseStatusException.class,()->api.add(owner,day,"vendor","inv-01","TECHNOLOGY",new BigDecimal("500"),"Duplicate",true,null)).getStatusCode().value());
  api.review(owner,id,new OwnerAccountingController.Evidence("OPERATING","Invoice reviewed"));
  assertArrayEquals(file.getBytes(),api.attachment(owner,id).getBody());
  var overview=api.overview(owner,day,day);
  assertEquals(2,((List<?>)overview.get("invoices")).size());
  assertEquals(0,new BigDecimal("2.00").compareTo((BigDecimal)((Map<?,?>)overview.get("gatewayEvidence")).get("charges")));
  assertEquals(2,((List<?>)overview.get("locationExpenses")).size());
  assertEquals(1,((List<?>)overview.get("centralExpenses")).size());
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)api.ledger(owner,day,day,0,"CENTRAL","hosting").get("rows");
  assertEquals("OPERATING",rows.get(0).get("treatment"));
  api.voidExpense(owner,id,new OwnerAccountingController.VoidRequest("Duplicate accounting source confirmed"));
  assertTrue(((List<?>)api.overview(owner,day,day).get("centralExpenses")).isEmpty());
  assertArrayEquals(file.getBytes(),api.attachment(owner,id).getBody());
 }
 @Test void estimatesAreAppendOnlyAndOwnerOnly(){
  var input=new LlpTaxEstimate.Input(2026,new BigDecimal("620000"),BigDecimal.ZERO,BigDecimal.ZERO,new BigDecimal("60000"));
  assertEquals(403,assertThrows(ResponseStatusException.class,()->api.calculate(staff,input)).getStatusCode().value());
  var r=api.saveEstimate(owner,new OwnerAccountingController.EstimateRequest(input,"Reviewed annual projection"));
  assertNotNull(r.get("id"));assertEquals(1,api.estimates(owner,2026).size());
 }
}
