package com.broandbro.qrapp.controller;
import java.math.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/location-ingredients")
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN','SUPERUSER')")
@Transactional
public class LocationIngredientController {
 private final JdbcTemplate db;
 public LocationIngredientController(JdbcTemplate db){this.db=db;}
 private record Scope(long actor,Long operator){}
 private static ResponseStatusException denied(){return new ResponseStatusException(HttpStatus.FORBIDDEN,"ingredient_access_denied");}
 private static ResponseStatusException bad(String message){return new ResponseStatusException(HttpStatus.BAD_REQUEST,message);}
 private Scope scope(Authentication auth,Long location){
  if(auth==null||location==null||db.queryForList("SELECT id FROM locations WHERE id=? AND is_active FOR NO KEY UPDATE",location).isEmpty())throw denied();
  var rows=db.query("""
   SELECT u.id,r.operator_id FROM users u JOIN locations l ON l.id=? AND l.is_active
   LEFT JOIN LATERAL (SELECT operator_id FROM location_operating_model_revision WHERE location_id=l.id ORDER BY id DESC LIMIT 1) r ON true
   WHERE u.phone=? AND u.active AND NOT u.must_change_password AND
    (u.role='SUPER_ADMIN' OR u.is_super_user OR
     (u.role='ADMIN' AND EXISTS(SELECT 1 FROM user_location_access g WHERE g.user_id=u.id AND g.location_id=l.id AND g.active AND g.role='ADMIN')
      AND (r.operator_id IS NULL OR EXISTS(SELECT 1 FROM food_court_operator_user m WHERE m.user_id=u.id AND m.operator_id=r.operator_id AND m.active))))
   """,(rs,n)->new Scope(rs.getLong("id"),rs.getObject("operator_id",Long.class)),location,auth.getName());
  if(rows.size()!=1)throw denied();return rows.get(0);
 }
 private static final String FILTER="location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)";
 private Map<String,Object> ingredient(Scope s,Long loc,Long id){
  var rows=db.queryForList("SELECT * FROM location_ingredient WHERE "+FILTER+" AND id=? FOR UPDATE",loc,s.operator(),id);
  if(rows.size()!=1)throw denied();return rows.get(0);
 }
 static boolean quantity(BigDecimal n){return n!=null&&n.signum()>=0&&n.scale()<=3&&n.compareTo(new BigDecimal("999999999999.999"))<=0;}
 static BigDecimal weighted(BigDecimal old,BigDecimal cost,BigDecimal added,BigDecimal rate){
  return old.multiply(cost).add(added.multiply(rate)).divide(old.add(added),6,RoundingMode.HALF_UP);
 }
 public record IngredientRequest(String name,String unit,BigDecimal lowThreshold){}
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> create(Authentication auth,@RequestParam Long locationId,@RequestBody IngredientRequest r){
  Scope s=scope(auth,locationId);
  if(r==null||r.name()==null||r.name().isBlank()||r.name().length()>120||r.unit()==null||!Set.of("KG","G","L","ML","UNIT").contains(r.unit())||!quantity(r.lowThreshold()))throw bad("invalid_ingredient");
  Long id=db.queryForObject("INSERT INTO location_ingredient(location_id,operator_id,name,unit,low_threshold,created_by) VALUES(?,?,?,?,?,?) RETURNING id",Long.class,locationId,s.operator(),r.name().trim(),r.unit(),r.lowThreshold(),s.actor());
  return Map.of("id",id);
 }
 @GetMapping public Map<String,Object> list(Authentication auth,@RequestParam Long locationId){
  Scope s=scope(auth,locationId);
  var items=db.queryForList("SELECT id,name,unit,on_hand AS \"onHand\",low_threshold AS \"lowThreshold\",average_unit_cost AS \"averageUnitCost\" FROM location_ingredient WHERE "+FILTER+" ORDER BY name",locationId,s.operator());
  var pending=db.queryForList("""
   SELECT c.order_id AS "orderId",c.created_at AS "createdAt",o.status,
   c.configured_item_lines AS "configuredItemLines",c.unconfigured_item_lines AS "unconfiguredItemLines",
   (SELECT count(*) FROM location_ingredient_consumption_line l WHERE l.order_id=c.order_id) AS "ingredientCount"
   FROM location_ingredient_consumption c JOIN orders o ON o.id=c.order_id
   WHERE c.location_id=? AND c.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND c.applied_at IS NULL
   ORDER BY c.created_at LIMIT 100
   """,locationId,s.operator());
  return Map.of("ingredients",items,"pendingConsumption",pending);
 }
 public record MovementRequest(String type,BigDecimal quantity,BigDecimal unitCost,String reason){}
 @PostMapping("/{id}/movement") @ResponseStatus(HttpStatus.NO_CONTENT)
 public void move(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestBody MovementRequest r){
  Scope s=scope(auth,locationId);var i=ingredient(s,locationId,id);
  if(r==null||r.type()==null||!Set.of("PURCHASE","WASTAGE","ADJUSTMENT").contains(r.type())||!quantity(r.quantity())
   ||(!r.type().equals("ADJUSTMENT")&&r.quantity().signum()==0)||r.reason()==null||r.reason().isBlank()||r.reason().length()>240)throw bad("invalid_movement");
  BigDecimal old=(BigDecimal)i.get("on_hand"),cost=(BigDecimal)i.get("average_unit_cost"),next,rate=cost;
  switch(r.type()){
   case "PURCHASE" -> {if(r.unitCost()==null||r.unitCost().signum()<=0||r.unitCost().scale()>6||r.unitCost().compareTo(new BigDecimal("9999999999.99"))>0)throw bad("purchase_cost_required");next=old.add(r.quantity());rate=weighted(old,cost,r.quantity(),r.unitCost());}
   case "WASTAGE" -> next=old.subtract(r.quantity());
   default -> {next=r.quantity();if(next.compareTo(old)>0&&cost.signum()==0)throw bad("record_costed_purchase_first");}
  }
  if(!quantity(next))throw bad("invalid_stock_balance");
  BigDecimal movementRate=r.type().equals("PURCHASE")?r.unitCost():cost;
  apply(id,s,old,next,rate,movementRate,r.type(),r.reason().trim(),null);
 }
 private void apply(Long id,Scope s,BigDecimal old,BigDecimal next,BigDecimal avg,BigDecimal rate,String type,String reason,Long order){
  db.update("UPDATE location_ingredient SET on_hand=?,average_unit_cost=? WHERE id=?",next,avg,id);
  db.update("INSERT INTO location_ingredient_movement(ingredient_id,movement_type,old_quantity,new_quantity,unit_cost,movement_cost,reason,order_id,actor_id) VALUES(?,?,?,?,?,?,?,?,?)",id,type,old,next,rate,next.subtract(old).abs().multiply(rate).setScale(2,RoundingMode.HALF_UP),reason,order,s.actor());
 }
 @GetMapping("/{id}/history") public List<Map<String,Object>> history(Authentication auth,@RequestParam Long locationId,@PathVariable Long id){
  Scope s=scope(auth,locationId);ingredient(s,locationId,id);
  return db.queryForList("SELECT movement_type AS \"type\",old_quantity AS \"oldQuantity\",new_quantity AS \"newQuantity\",movement_cost AS \"cost\",reason,order_id AS \"orderId\",created_at AS \"createdAt\" FROM location_ingredient_movement WHERE ingredient_id=? ORDER BY id DESC LIMIT 200",id);
 }
 @GetMapping("/menu") public List<Map<String,Object>> menu(Authentication auth,@RequestParam Long locationId){
  scope(auth,locationId);return db.queryForList("SELECT id,name FROM menu_item WHERE location_id=? ORDER BY name,id",locationId);
 }
 @GetMapping("/recipes") public List<Map<String,Object>> recipes(Authentication auth,@RequestParam Long locationId){
  Scope s=scope(auth,locationId);return db.queryForList("""
   SELECT r.menu_item_id AS "menuItemId",r.ingredient_id AS "ingredientId",r.quantity
   FROM location_ingredient_recipe r JOIN location_ingredient i ON i.id=r.ingredient_id JOIN menu_item m ON m.id=r.menu_item_id
   WHERE i.location_id=? AND i.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND m.location_id=i.location_id
   ORDER BY r.menu_item_id,r.ingredient_id
   """,locationId,s.operator());
 }
 public record RecipeRequest(Long menuItemId,Long ingredientId,BigDecimal quantity){}
 @PutMapping("/recipe") @ResponseStatus(HttpStatus.NO_CONTENT)
 public void recipe(Authentication auth,@RequestParam Long locationId,@RequestBody RecipeRequest r){
  Scope s=scope(auth,locationId);if(r==null||r.menuItemId()==null||r.ingredientId()==null||!quantity(r.quantity()))throw bad("invalid_recipe");
  ingredient(s,locationId,r.ingredientId());
  if(db.queryForList("SELECT id FROM menu_item WHERE id=? AND location_id=?",r.menuItemId(),locationId).size()!=1)throw denied();
  if(r.quantity().signum()==0)db.update("DELETE FROM location_ingredient_recipe WHERE menu_item_id=? AND ingredient_id=?",r.menuItemId(),r.ingredientId());
  else db.update("INSERT INTO location_ingredient_recipe(menu_item_id,ingredient_id,quantity,updated_by) VALUES(?,?,?,?) ON CONFLICT(menu_item_id,ingredient_id) DO UPDATE SET quantity=excluded.quantity,updated_by=excluded.updated_by,updated_at=now()",r.menuItemId(),r.ingredientId(),r.quantity(),s.actor());
 }
 @GetMapping("/consumption/{orderId}/preview")
 public List<Map<String,Object>> preview(Authentication auth,@RequestParam Long locationId,@PathVariable Long orderId){
  Scope s=scope(auth,locationId);
  return db.queryForList("""
   SELECT i.name,i.unit,l.quantity,i.on_hand AS "onHand",i.average_unit_cost AS "averageUnitCost"
   FROM location_ingredient_consumption c JOIN location_ingredient_consumption_line l ON l.order_id=c.order_id
   JOIN location_ingredient i ON i.id=l.ingredient_id
   WHERE c.order_id=? AND c.location_id=? AND c.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
     AND i.location_id=c.location_id AND i.operator_id IS NOT DISTINCT FROM c.operator_id
   ORDER BY i.name,i.id
   """,orderId,locationId,s.operator());
 }
 @PostMapping("/consumption/{orderId}") @ResponseStatus(HttpStatus.NO_CONTENT)
 public void consume(Authentication auth,@RequestParam Long locationId,@PathVariable Long orderId){
  Scope s=scope(auth,locationId);
  var rows=db.queryForList("SELECT c.applied_at,o.status FROM location_ingredient_consumption c JOIN orders o ON o.id=c.order_id WHERE c.order_id=? AND c.location_id=? AND c.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) FOR UPDATE OF c,o",orderId,locationId,s.operator());
  if(rows.size()!=1)throw denied();var row=rows.get(0);if(row.get("applied_at")!=null)return;
  if(!Set.of("COMPLETED","DELIVERED").contains(String.valueOf(row.get("status"))))throw bad("order_not_completed");
  var lines=db.queryForList("SELECT ingredient_id,quantity FROM location_ingredient_consumption_line WHERE order_id=? ORDER BY ingredient_id",orderId);
  if(lines.isEmpty())throw bad("no_recipe_lines");
  for(var line:lines){
   Long id=((Number)line.get("ingredient_id")).longValue();var i=ingredient(s,locationId,id);
   BigDecimal old=(BigDecimal)i.get("on_hand"),cost=(BigDecimal)i.get("average_unit_cost"),next=old.subtract((BigDecimal)line.get("quantity"));
   if(next.signum()<0||cost.signum()<=0)throw bad("insufficient_or_uncosted_ingredient_stock");
   apply(id,s,old,next,cost,cost,"CONSUMPTION","Completed order recipe",orderId);
  }
  db.update("UPDATE location_ingredient_consumption SET applied_at=now(),applied_by=? WHERE order_id=?",s.actor(),orderId);
 }
}
