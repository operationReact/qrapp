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

 public record WorkdayRequest(java.time.LocalDate date,java.time.LocalTime shiftStart,java.time.LocalTime shiftEnd,String status,java.math.BigDecimal dailyRate,String note){}
 static java.math.BigDecimal estimatedPay(String status,java.math.BigDecimal rate){
  if(rate==null||status==null||status.equals("UNMARKED"))return null;
  return switch(status){
   case "PRESENT","PAID_LEAVE" -> rate;
   case "HALF_DAY" -> rate.divide(new java.math.BigDecimal("2"),2,java.math.RoundingMode.HALF_UP);
   case "ABSENT","UNPAID_LEAVE" -> java.math.BigDecimal.ZERO;
   case "WEEKLY_OFF" -> null;
   default -> throw new IllegalArgumentException("invalid_status");
  };
 }
 static void validateWorkday(WorkdayRequest r){
  var today=com.broandbro.qrapp.time.BusinessTime.today();
  if(r==null||r.date()==null||r.date().isAfter(today.plusDays(366))||r.status()==null
   ||!java.util.Set.of("UNMARKED","PRESENT","HALF_DAY","ABSENT","PAID_LEAVE","UNPAID_LEAVE","WEEKLY_OFF").contains(r.status())
   ||(r.date().isAfter(today)&&!r.status().equals("UNMARKED"))
   ||((r.shiftStart()==null)!=(r.shiftEnd()==null))
   ||(r.shiftStart()!=null&&!r.shiftEnd().isAfter(r.shiftStart()))
   ||(r.dailyRate()!=null&&(r.dailyRate().signum()<0||r.dailyRate().scale()>2||r.dailyRate().compareTo(new java.math.BigDecimal("9999999999.99"))>0))
   ||(r.note()!=null&&r.note().length()>240))
    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_workday");
 }
 @GetMapping("/workdays")
 public Map<String,Object> workdays(Authentication auth,@RequestParam Long locationId,@RequestParam java.time.LocalDate from,@RequestParam java.time.LocalDate to){
  if(from==null||to==null||to.isBefore(from)||java.time.temporal.ChronoUnit.DAYS.between(from,to)>31)
    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_period");
  Scope s=scope(auth,locationId);
  var rows=jdbc.queryForList("""
      SELECT w.id,w.user_id AS "userId",w.work_date AS "workDate",w.shift_start AS "shiftStart",w.shift_end AS "shiftEnd",
         w.attendance_status AS status,w.daily_rate AS "dailyRate",w.note
      FROM location_staff_workday w
      WHERE w.location_id=? AND w.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
        AND w.work_date BETWEEN ? AND ?
        AND w.user_id IN (SELECT u.id
      """+OWNED+") ORDER BY w.work_date DESC,w.user_id",locationId,s.operatorId(),from,to,locationId,s.operatorId());
  java.math.BigDecimal total=java.math.BigDecimal.ZERO;
  long incomplete=0;
  for(var row:rows){
   var estimate=estimatedPay((String)row.get("status"),(java.math.BigDecimal)row.get("dailyRate"));
   row.put("estimatedPay",estimate);
   if(estimate==null)incomplete++;else total=total.add(estimate);
  }
  return Map.of("workdays",rows,"estimatedGross",total,"incompleteRecords",incomplete);
 }
 @PutMapping("/{id}/workday")
 @ResponseStatus(HttpStatus.NO_CONTENT)
 public void saveWorkday(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestBody WorkdayRequest request){
  validateWorkday(request);Scope s=scope(auth,locationId);requireTarget(s,locationId,id);
  // Lock the staff row through requireTarget. The audit and upsert commit together.
  var before=jdbc.queryForList("""
      SELECT to_jsonb(w)::text AS state FROM location_staff_workday w
      WHERE user_id=? AND work_date=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
      """,id,request.date(),locationId,s.operatorId());
  if(before.isEmpty()&&jdbc.queryForList("SELECT u.id "+OWNED+" AND u.id=? AND u.active AND g.active",locationId,s.operatorId(),id).isEmpty())
     throw denied();
  var saved=jdbc.queryForList("""
      INSERT INTO location_staff_workday(user_id,location_id,operator_id,work_date,shift_start,shift_end,attendance_status,daily_rate,note,updated_by)
      VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id,work_date) DO UPDATE SET shift_start=excluded.shift_start,shift_end=excluded.shift_end,
         attendance_status=excluded.attendance_status,daily_rate=excluded.daily_rate,note=excluded.note,updated_by=excluded.updated_by,updated_at=now()
      WHERE location_staff_workday.location_id=excluded.location_id
        AND location_staff_workday.operator_id IS NOT DISTINCT FROM excluded.operator_id
      RETURNING id,to_jsonb(location_staff_workday)::text AS state
      """,id,locationId,s.operatorId(),request.date(),request.shiftStart(),request.shiftEnd(),request.status(),request.dailyRate(),request.note(),s.actorId());
  if(saved.size()!=1)throw denied();
  jdbc.update("INSERT INTO location_staff_workday_audit(workday_id,actor_id,before_state,after_state) VALUES(?,?,CAST(? AS JSONB),CAST(? AS JSONB))",
     saved.get(0).get("id"),s.actorId(),before.isEmpty()?null:before.get(0).get("state"),saved.get(0).get("state"));
 }

 public record PayrollRequest(java.time.LocalDate month,java.math.BigDecimal basePay,Integer overtimeMinutes,java.math.BigDecimal overtimeRate,
   java.math.BigDecimal allowances,java.math.BigDecimal pf,java.math.BigDecimal esi,java.math.BigDecimal tds,java.math.BigDecimal professionalTax,
   java.math.BigDecimal otherDeductions,String evidence,boolean reviewed){}
 static java.math.BigDecimal overtimePay(int minutes,java.math.BigDecimal rate){
   return rate.multiply(java.math.BigDecimal.valueOf(minutes)).divide(java.math.BigDecimal.valueOf(60),2,java.math.RoundingMode.HALF_UP);
 }
 @PostMapping("/{id}/payroll-review") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> payroll(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestBody PayrollRequest r){
  Scope s=scope(auth,locationId);requireTarget(s,locationId,id);
  if(r==null||r.month()==null||r.month().getDayOfMonth()!=1||r.month().isAfter(com.broandbro.qrapp.time.BusinessTime.today().withDayOfMonth(1))||r.overtimeMinutes()==null||r.overtimeMinutes()<0||r.overtimeMinutes()>44640||!r.reviewed()||r.evidence()==null||r.evidence().isBlank()||r.evidence().length()>500)
   throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"payroll_review_required");
  for(var amount:new java.math.BigDecimal[]{r.basePay(),r.overtimeRate(),r.allowances(),r.pf(),r.esi(),r.tds(),r.professionalTax(),r.otherDeductions()})
   if(amount==null||amount.signum()<0||amount.scale()>2||amount.compareTo(new java.math.BigDecimal("9999999999.99"))>0)
    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_payroll_amount");
  var overtime=overtimePay(r.overtimeMinutes(),r.overtimeRate());
  var gross=r.basePay().add(overtime).add(r.allowances());
  var net=gross.subtract(r.pf()).subtract(r.esi()).subtract(r.tds()).subtract(r.professionalTax()).subtract(r.otherDeductions());
  if(net.signum()<0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"deductions_exceed_gross");
  Long review=dbPayrollInsert(s,locationId,id,r,overtime,gross,net);
  return Map.of("id",review,"gross",gross,"net",net);
 }
 private Long dbPayrollInsert(Scope s,Long locationId,Long id,PayrollRequest r,java.math.BigDecimal overtime,java.math.BigDecimal gross,java.math.BigDecimal net){
  return jdbc.queryForObject("""
    INSERT INTO location_staff_payroll_review(user_id,location_id,operator_id,pay_month,base_pay,overtime_minutes,overtime_hourly_rate,overtime_pay,
     allowances,employee_pf,employee_esi,tds,professional_tax,other_deductions,gross,net,evidence,reviewed_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id
    """,Long.class,id,locationId,s.operatorId(),r.month(),r.basePay(),r.overtimeMinutes(),r.overtimeRate(),overtime,r.allowances(),r.pf(),r.esi(),r.tds(),r.professionalTax(),r.otherDeductions(),gross,net,r.evidence().trim(),s.actorId());
 }
 @GetMapping("/payroll-reviews")
 public List<Map<String,Object>> payrollReviews(Authentication auth,@RequestParam Long locationId,@RequestParam java.time.LocalDate month){
  if(month==null||month.getDayOfMonth()!=1)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_month");
  Scope s=scope(auth,locationId);
  return jdbc.queryForList("""
   SELECT p.id,p.user_id AS "userId",p.pay_month AS month,p.base_pay AS "basePay",p.overtime_minutes AS "overtimeMinutes",
    p.overtime_hourly_rate AS "overtimeRate",p.overtime_pay AS "overtimePay",p.allowances,p.employee_pf AS pf,p.employee_esi AS esi,p.tds,
    p.professional_tax AS "professionalTax",p.other_deductions AS "otherDeductions",p.gross,p.net,p.evidence,p.created_at AS "createdAt"
   FROM location_staff_payroll_review p WHERE p.location_id=? AND p.operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
    AND p.pay_month=? AND p.user_id IN (SELECT u.id
   """+OWNED+") ORDER BY p.id DESC",locationId,s.operatorId(),month,locationId,s.operatorId());
 }

 public record PayPolicyRequest(java.time.LocalDate effectiveMonth,String payBasis,java.math.BigDecimal baseRate,
   java.math.BigDecimal standardPaidDays,Boolean weeklyOffPaid,java.math.BigDecimal overtimeRate,
   java.math.BigDecimal pfRate,java.math.BigDecimal pfBase,java.math.BigDecimal esiRate,java.math.BigDecimal esiBase,
   java.math.BigDecimal tds,java.math.BigDecimal professionalTax,String evidence,boolean reviewed){}
 static java.math.BigDecimal percentage(java.math.BigDecimal base,java.math.BigDecimal rate){
  return base.multiply(rate).divide(new java.math.BigDecimal("100"),2,java.math.RoundingMode.HALF_UP);
 }
 static java.math.BigDecimal policyBase(String basis,java.math.BigDecimal rate,java.math.BigDecimal paidDays,java.math.BigDecimal standardDays){
  if("DAILY".equals(basis))return rate.multiply(paidDays).setScale(2,java.math.RoundingMode.HALF_UP);
  return rate.multiply(paidDays.min(standardDays)).divide(standardDays,2,java.math.RoundingMode.HALF_UP);
 }
 @PostMapping("/{id}/pay-policy") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> savePolicy(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestBody PayPolicyRequest r){
  Scope s=scope(auth,locationId);requireTarget(s,locationId,id);
  if(r==null||r.effectiveMonth()==null||r.effectiveMonth().getDayOfMonth()!=1||r.payBasis()==null||!java.util.Set.of("DAILY","MONTHLY").contains(r.payBasis())||r.weeklyOffPaid()==null||!r.reviewed()||r.evidence()==null||r.evidence().isBlank()||r.evidence().length()>500)
   throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"verified_policy_required");
  for(var amount:new java.math.BigDecimal[]{r.baseRate(),r.overtimeRate(),r.pfBase(),r.esiBase(),r.tds(),r.professionalTax()})
   if(amount==null||amount.signum()<0||amount.scale()>2||amount.compareTo(new java.math.BigDecimal("9999999999.99"))>0)
    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_policy_amount");
  for(var rate:new java.math.BigDecimal[]{r.pfRate(),r.esiRate()})
   if(rate==null||rate.signum()<0||rate.scale()>4||rate.compareTo(new java.math.BigDecimal("100"))>0)
    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_policy_rate");
  if(r.standardPaidDays()==null||r.standardPaidDays().signum()<=0||r.standardPaidDays().scale()>2||r.standardPaidDays().compareTo(new java.math.BigDecimal("31"))>0)
   throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_standard_paid_days");
  Long policy=jdbc.queryForObject("""
   INSERT INTO location_staff_pay_policy(user_id,location_id,operator_id,effective_month,pay_basis,base_rate,standard_paid_days,weekly_off_paid,
     overtime_hourly_rate,pf_rate,pf_assessment_base,esi_rate,esi_assessment_base,tds,professional_tax,evidence,reviewed_by)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id
   """,Long.class,id,locationId,s.operatorId(),r.effectiveMonth(),r.payBasis(),r.baseRate(),r.standardPaidDays(),r.weeklyOffPaid(),
     r.overtimeRate(),r.pfRate(),r.pfBase(),r.esiRate(),r.esiBase(),r.tds(),r.professionalTax(),r.evidence().trim(),s.actorId());
  return Map.of("id",policy);
 }
 @GetMapping("/{id}/pay-policy-draft")
 public Map<String,Object> policyDraft(Authentication auth,@RequestParam Long locationId,@PathVariable Long id,@RequestParam java.time.LocalDate month){
  Scope s=scope(auth,locationId);requireTarget(s,locationId,id);
  if(month==null||month.getDayOfMonth()!=1||month.isAfter(com.broandbro.qrapp.time.BusinessTime.today().withDayOfMonth(1)))
   throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid_month");
  var policies=jdbc.queryForList("""
   SELECT * FROM location_staff_pay_policy WHERE user_id=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT)
     AND effective_month<=? ORDER BY effective_month DESC,id DESC LIMIT 1
   """,id,locationId,s.operatorId(),month);
  if(policies.isEmpty())return Map.of("available",false);
  var p=policies.get(0);
  var days=jdbc.queryForMap("""
   SELECT count(*) AS recorded,count(*) FILTER(WHERE attendance_status='UNMARKED') AS unmarked,
      coalesce(sum(CASE WHEN attendance_status IN ('PRESENT','PAID_LEAVE') THEN 1 WHEN attendance_status='HALF_DAY' THEN 0.5
       WHEN attendance_status='WEEKLY_OFF' AND ? THEN 1 ELSE 0 END),0) AS paid
   FROM location_staff_workday WHERE user_id=? AND location_id=? AND operator_id IS NOT DISTINCT FROM CAST(? AS BIGINT) AND work_date>=? AND work_date<?
   """,p.get("weekly_off_paid"),id,locationId,s.operatorId(),month,month.plusMonths(1));
  var paid=(java.math.BigDecimal)days.get("paid");
  var base=policyBase((String)p.get("pay_basis"),(java.math.BigDecimal)p.get("base_rate"),paid,(java.math.BigDecimal)p.get("standard_paid_days"));
  var result=new java.util.LinkedHashMap<String,Object>();
  result.put("available",true);result.put("policyId",p.get("id"));result.put("evidence",p.get("evidence"));result.put("paidDays",paid);
  result.put("unmarkedDays",days.get("unmarked"));result.put("unrecordedCalendarDays",month.lengthOfMonth()-((Number)days.get("recorded")).longValue());
  result.put("basePay",base);result.put("overtimeRate",p.get("overtime_hourly_rate"));
  result.put("pf",percentage((java.math.BigDecimal)p.get("pf_assessment_base"),(java.math.BigDecimal)p.get("pf_rate")));
  result.put("esi",percentage((java.math.BigDecimal)p.get("esi_assessment_base"),(java.math.BigDecimal)p.get("esi_rate")));
  result.put("tds",p.get("tds"));result.put("professionalTax",p.get("professional_tax"));
  return result;
 }
}
