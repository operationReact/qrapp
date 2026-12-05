package com.broandbro.qrapp.cost;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.ssm.SsmClient;
import software.amazon.awssdk.services.ssm.model.ParameterNotFoundException;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
@Service
@Slf4j
public class AdminCostService {
 private final JdbcTemplate db;private final ObjectMapper json;private final Environment env;
 private final String region;private Map<String,Object> cachedAws;private Instant cachedUntil=Instant.EPOCH;
 public AdminCostService(JdbcTemplate db,ObjectMapper json,Environment env,@Value("${BROANDBRO_COST_SNAPSHOT_REGION:ap-south-1}") String region){this.db=db;this.json=json;this.env=env;this.region=region;}
 public static LocalDate fromDate(String period,LocalDate today){return switch(period){case "today"->today;case "7d"->today.minusDays(6);case "month"->today.withDayOfMonth(1);case "previous"->today.minusMonths(1).withDayOfMonth(1);default->throw new IllegalArgumentException("Unsupported cost period");};}
 public Map<String,Object> summary(Long locationId,String period){
  LocalDate today=LocalDate.now(ZoneOffset.UTC),from=fromDate(period,today),end="previous".equals(period)?today.withDayOfMonth(1):today.plusDays(1);
  Timestamp start=Timestamp.from(from.atStartOfDay().toInstant(ZoneOffset.UTC)),stop=Timestamp.from(end.atStartOfDay().toInstant(ZoneOffset.UTC));
  String scope=locationId==null?"":" AND location_id=?";
  Object[] args=locationId==null?new Object[]{start,stop}:new Object[]{start,stop,locationId};
  String base=" FROM image_spend_event WHERE started_at>=? AND started_at<?";
  String aggregates="count(*) AS attempts,count(*) FILTER (WHERE state='RESPONDED') AS responses,count(*) FILTER (WHERE state='REJECTED') AS rejected,count(*) FILTER (WHERE state IN ('UNKNOWN','STARTED')) AS uncertain,count(*) FILTER(WHERE state='RESPONDED' AND output_estimate_usd IS NULL) AS unpriced, sum(output_estimate_usd) AS output_estimate_usd,sum(input_tokens) AS input_tokens,sum(output_tokens) AS output_tokens";
  var total=db.queryForMap("SELECT "+aggregates+base+scope,args);
  var rows=db.queryForList("SELECT e.location_id,coalesce(l.name,'Shared / unattributed') AS location_name,count(*) AS attempts,count(*) FILTER(WHERE e.state='RESPONDED') AS responses,count(*) FILTER(WHERE e.state IN ('UNKNOWN','STARTED')) AS uncertain,sum(e.output_estimate_usd) AS output_estimate_usd FROM image_spend_event e LEFT JOIN locations l ON l.id=e.location_id WHERE e.started_at>=? AND e.started_at<?"+(locationId==null?"":" AND e.location_id=?")+" GROUP BY e.location_id,l.name ORDER BY location_name",args);
  var operations=db.queryForList("SELECT operation,"+aggregates+base+scope+" GROUP BY operation ORDER BY operation",args);
  var history=db.queryForList("SELECT id,location_id,operation,subject_id,batch_id,model,quality,image_size,state,input_tokens,output_tokens,output_estimate_usd,started_at"+base+scope+" ORDER BY started_at DESC,id DESC LIMIT 50",args);
  Map<String,Object> r=new LinkedHashMap<>();r.put("locationId",locationId);r.put("period",period);r.put("from",from);r.put("to",end.minusDays(1));r.put("currency","USD");r.put("ai",total);r.put("locations",rows);r.put("operations",operations);r.put("recentAttempts",history);r.put("trackingSince",db.queryForObject("SELECT started_at FROM cost_tracking_coverage WHERE id=1",Timestamp.class));
  r.put("aws",awsSnapshot());return r;
 }
 private synchronized Map<String,Object> awsSnapshot(){
  if(Instant.now().isBefore(cachedUntil)&&cachedAws!=null)return cachedAws;
  Map<String,Object> result;
  if(!Arrays.asList(env.getActiveProfiles()).contains("prod"))return Map.of("status","UNAVAILABLE","reason","AWS snapshot is production-only");
  try(SsmClient client=SsmClient.builder().region(Region.of(region)).overrideConfiguration(c->c.apiCallTimeout(Duration.ofSeconds(5))).build()){
   var value=client.getParameter(p->p.name("/broandbro/backend/prod/cost-snapshot")).parameter().value();
   result=json.readValue(value,new TypeReference<Map<String,Object>>(){});
   if(!"broandbro".equals(result.get("application")))throw new IllegalArgumentException("Snapshot application mismatch");
  }catch(ParameterNotFoundException e){result=Map.of("status","PENDING","reason","No AWS allocation snapshot has been published");}
  catch(Exception e){log.warn("Bro & Bro AWS snapshot unavailable: {}",e.getClass().getSimpleName());result=Map.of("status","UNAVAILABLE","reason","AWS billing snapshot unavailable");}
  cachedAws=result;cachedUntil=Instant.now().plusSeconds(600);return result;
 }
}
