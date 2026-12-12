package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.core.Authentication;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class LocationIngredientDatabaseTest extends OperatingModelDatabaseTest {
 private LocationIngredientController controller;
 private Authentication auth;
 private TransactionTemplate transaction;
 @BeforeEach void ingredientSchema() throws Exception {
  db.execute("ALTER TABLE users ADD COLUMN phone TEXT, ADD COLUMN active BOOLEAN, ADD COLUMN must_change_password BOOLEAN, ADD COLUMN role TEXT, ADD COLUMN is_super_user BOOLEAN");
  db.execute("CREATE TABLE user_location_access(user_id BIGINT,location_id BIGINT,role TEXT,active BOOLEAN)");
  db.execute("CREATE TABLE menu_item(id BIGINT PRIMARY KEY,location_id BIGINT,name TEXT)");
  db.execute("CREATE TABLE order_item(id BIGINT PRIMARY KEY,order_id BIGINT,item_id BIGINT,quantity INTEGER)");
  for(String migration:java.util.List.of("V184__location_admin_staff_delegation.sql","V185__location_staff_attendance.sql","V186__location_ingredient_inventory.sql","V187__operator_financial_payroll_review.sql")){
   try(var in=new ClassPathResource("db/migration/"+migration).getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
  }
  db.execute("INSERT INTO users VALUES(1,'fixture',true,false,'ADMIN',false)");
  db.execute("INSERT INTO user_location_access VALUES(1,1,'ADMIN',true)");
  db.execute("INSERT INTO food_court_operator_user(user_id,operator_id,created_by) VALUES(1,1,'test')");
  db.execute("INSERT INTO menu_item VALUES(1,1,'Rice dish'),(2,2,'Other location')");
  controller=new LocationIngredientController(db);
  auth=mock(Authentication.class);when(auth.getName()).thenReturn("fixture");
  transaction=new TransactionTemplate(new DataSourceTransactionManager(db.getDataSource()));
 }
 private BigDecimal bd(String s){return new BigDecimal(s);}
 private Long stock(String name,String qty){
  Long id=((Number)controller.create(auth,1L,new LocationIngredientController.IngredientRequest(name,"KG",bd("1"))).get("id")).longValue();
  controller.move(auth,1L,id,new LocationIngredientController.MovementRequest("PURCHASE",bd(qty),bd("100"),"fixture purchase"));
  return id;
 }
 private void balance(Long id,String expected){
  assertEquals(0,bd(expected).compareTo(db.queryForObject("SELECT on_hand FROM location_ingredient WHERE id=?",BigDecimal.class,id)));
 }
 @Test void completedOrdersSnapshotRecipeAndApplyExactlyOnce(){
  agreement(1,8,5);Long rice=stock("Rice","10");
  controller.recipe(auth,1L,new LocationIngredientController.RecipeRequest(1L,rice,bd("0.250")));
  assertThrows(ResponseStatusException.class,()->controller.recipe(auth,1L,new LocationIngredientController.RecipeRequest(2L,rice,bd("0.250"))));
  order(101,"READY","PAID",false);db.execute("INSERT INTO order_item VALUES(1,101,1,4)");
  db.execute("UPDATE orders SET status='COMPLETED' WHERE id=101");
  controller.recipe(auth,1L,new LocationIngredientController.RecipeRequest(1L,rice,bd("0.500")));
  transaction.executeWithoutResult(t->controller.consume(auth,1L,101L));balance(rice,"9");
  db.execute("UPDATE orders SET status='READY' WHERE id=101");
  db.execute("UPDATE orders SET status='COMPLETED' WHERE id=101");
  transaction.executeWithoutResult(t->controller.consume(auth,1L,101L));balance(rice,"9");
  assertEquals(1,db.queryForObject("SELECT count(*) FROM location_ingredient_movement WHERE order_id=101",Integer.class));
  assertEquals(0,bd("100").compareTo(db.queryForObject("SELECT movement_cost FROM location_ingredient_movement WHERE order_id=101",BigDecimal.class)));
 }
 @Test void shortageRollsBackAllIngredientDeductions(){
  agreement(1,8,5);Long rice=stock("Rice","10"),oil=stock("Oil","1");
  controller.recipe(auth,1L,new LocationIngredientController.RecipeRequest(1L,rice,bd("1")));
  controller.recipe(auth,1L,new LocationIngredientController.RecipeRequest(1L,oil,bd("2")));
  order(102,"READY","PAID",false);db.execute("INSERT INTO order_item VALUES(2,102,1,1)");
  db.execute("UPDATE orders SET status='COMPLETED' WHERE id=102");
  assertThrows(ResponseStatusException.class,()->transaction.executeWithoutResult(t->controller.consume(auth,1L,102L)));
  balance(rice,"10");balance(oil,"1");
  assertNull(db.queryForObject("SELECT applied_at FROM location_ingredient_consumption WHERE order_id=102",java.time.OffsetDateTime.class));
  assertThrows(ResponseStatusException.class,()->controller.list(auth,2L));
 }
}
