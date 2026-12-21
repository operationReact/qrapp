package com.broandbro.qrapp.service.ai;

import com.broandbro.qrapp.config.OpenAiProperties;
import com.broandbro.qrapp.exception.ImageProviderThrottleException;
import com.broandbro.qrapp.prompt.CategoryImageQuality;
import com.broandbro.qrapp.prompt.FoodImagePromptBuilder;
import com.broandbro.qrapp.storage.ImageStorageService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.cache.CacheManager;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.Executor;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
@Slf4j
public class MenuImageBatchService {
    public static final int MIN_INTERVAL_SECONDS=20;
    public static final int MAX_RATE_REJECTIONS=3;
    private static final String ELIGIBLE="m.location_id=? AND m.is_deleted=false AND m.product_id IS NULL AND m.product_type='PREPARED_FOOD' AND (m.image_url IS NULL OR btrim(m.image_url)='') AND coalesce(m.image_generation_status,'')<>'PROCESSING'";
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final ImageGenerationService ai;
    private final FoodImagePromptBuilder prompts;
    private final ImageStorageService storage;
    private final OpenAiProperties props;
    private final CacheManager caches;
    private final Executor executor;
    private final AtomicBoolean workerActive=new AtomicBoolean();
    public MenuImageBatchService(JdbcTemplate jdbc,PlatformTransactionManager manager,ImageGenerationService ai,
        FoodImagePromptBuilder prompts,ImageStorageService storage,OpenAiProperties props,CacheManager caches,
        @Qualifier("imageGenerationExecutor") Executor executor) {
        this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.ai=ai;this.prompts=prompts;
        this.storage=storage;this.props=props;this.caches=caches;this.executor=executor;
    }
    public static long backoffSeconds(int attempts,long retryAfter) {
        return Math.max(retryAfter,Math.min(300,30L*(1L<<Math.min(3,Math.max(0,attempts-1))))+ThreadLocalRandom.current().nextInt(0,11));
    }
    public static BigDecimal estimateUnit(String model,String quality,String size) {
        return "gpt-image-2".equals(model)&&"low".equals(quality)&&"1024x1024".equals(size)?new BigDecimal("0.006"):null;
    }
    private record Task(long id,long batchId,long itemId,long locationId,int attempts,String model,String quality,String size,boolean diagnostic){}
    public Map<String,Object> status(long locationId) {
        List<Map<String,Object>> jobs=jdbc.queryForList("SELECT id,state,reason,model,quality,image_size,created_at,updated_at,diagnostic_requested FROM menu_image_batch WHERE location_id=? ORDER BY CASE WHEN state IN ('RUNNING','PAUSED') THEN 0 ELSE 1 END,id DESC LIMIT 1",locationId);
        Map<String,Object> result=new LinkedHashMap<>();
        int eligible=jdbc.queryForObject("SELECT count(*) FROM menu_item m WHERE "+ELIGIBLE,Integer.class,locationId);
        int excluded=jdbc.queryForObject("SELECT count(*) FROM menu_item m WHERE m.location_id=? AND m.is_deleted=false AND (m.image_url IS NULL OR btrim(m.image_url)='') AND (m.product_id IS NOT NULL OR m.product_type<>'PREPARED_FOOD')",Integer.class,locationId);
        result.put("locationId",locationId); result.put("eligible",eligible); result.put("excludedRetail",excluded);
        result.put("model",props.getImageModel());result.put("quality",props.getImageQuality());result.put("imageSize",props.getImageSize());
        result.put("unitOutputUsd",estimateUnit(props.getImageModel(),props.getImageQuality(),props.getImageSize()));
        result.put("minIntervalSeconds",MIN_INTERVAL_SECONDS);
        result.put("nextRequestAt",jdbc.queryForObject("SELECT next_request_at FROM menu_image_batch_gate WHERE id=1",Timestamp.class));
        if(jobs.isEmpty()){result.put("job",null);result.put("items",List.of());return result;}
        Map<String,Object> job=jobs.get(0);
        long id=((Number)job.get("id")).longValue();
        List<Map<String,Object>> items=jdbc.queryForList("SELECT id,menu_item_id,item_name,state,attempts,next_attempt_at,started_at,updated_at,message,image_url FROM menu_image_batch_item WHERE batch_id=? ORDER BY id",id);
        Map<String,Integer> counts=new LinkedHashMap<>();
        for(String state:List.of("PENDING","RUNNING","WAITING","DONE","FAILED","SKIPPED","CANCELLED"))counts.put(state,0);
        for(Map<String,Object> item:items) counts.merge((String)item.get("state"),1,Integer::sum);
        job.put("counts",counts);job.put("total",items.size());
        job.put("unitOutputUsd",estimateUnit((String)job.get("model"),(String)job.get("quality"),(String)job.get("image_size")));
        job.put("spend",jdbc.queryForMap("SELECT count(*) AS dispatched,count(*) FILTER(WHERE state='RESPONDED') AS responses,count(*) FILTER(WHERE state IN ('STARTED','UNKNOWN') OR (state='RESPONDED' AND output_estimate_usd IS NULL)) AS uncertain,sum(output_estimate_usd) AS output_estimate_usd,sum(input_tokens) AS input_tokens,sum(output_tokens) AS output_tokens FROM image_spend_event WHERE batch_id=? AND location_id=?",id,locationId));
        var spendRows=jdbc.queryForList("SELECT subject_id,sum(output_estimate_usd) AS output_estimate_usd,count(*) AS dispatched,count(*) FILTER(WHERE state IN ('STARTED','UNKNOWN') OR (state='RESPONDED' AND output_estimate_usd IS NULL)) AS uncertain FROM image_spend_event WHERE batch_id=? AND location_id=? GROUP BY subject_id",id,locationId);
        Map<Long,Map<String,Object>> spendByItem=new HashMap<>();
        for(var row:spendRows)if(row.get("subject_id") instanceof Number n)spendByItem.put(n.longValue(),row);
        for(var item:items)item.put("spend",spendByItem.get(((Number)item.get("menu_item_id")).longValue()));
        result.put("job",job);result.put("items",items);
        return result;
    }
    public Map<String,Object> start(long locationId,int limit) {
        tx.executeWithoutResult(status->{
            jdbc.queryForObject("SELECT id FROM locations WHERE id=? FOR UPDATE",Long.class,locationId);
            Integer active=jdbc.queryForObject("SELECT count(*) FROM menu_image_batch WHERE location_id=? AND state IN ('RUNNING','PAUSED')",Integer.class,locationId);
            if(active>0 || jdbc.queryForObject("SELECT count(*) FROM menu_image_batch_item i JOIN menu_image_batch b ON b.id=i.batch_id WHERE b.location_id=? AND i.state='RUNNING'",Integer.class,locationId)>0)return;
            List<Map<String,Object>> rows=jdbc.queryForList("SELECT m.id,m.name FROM menu_item m WHERE "+ELIGIBLE+" ORDER BY m.id LIMIT ?",locationId,Math.max(1,limit));
            if(rows.isEmpty())return;
            Long id=jdbc.queryForObject("INSERT INTO menu_image_batch(location_id,state,model,quality,image_size) VALUES (?,'RUNNING',?,?,?) RETURNING id",Long.class,locationId,props.getImageModel(),props.getImageQuality(),props.getImageSize());
            for(var row:rows) jdbc.update("INSERT INTO menu_image_batch_item(batch_id,menu_item_id,item_name) VALUES(?,?,?)",id,row.get("id"),row.get("name"));
        });
        return status(locationId);
    }
    public boolean hasActiveItem(long locationId,long itemId) {
        return jdbc.queryForObject("SELECT count(*) FROM menu_image_batch_item i JOIN menu_image_batch b ON b.id=i.batch_id WHERE b.location_id=? AND i.menu_item_id=? AND (i.state='RUNNING' OR (b.state IN ('RUNNING','PAUSED') AND i.state IN ('PENDING','WAITING')))",Integer.class,locationId,itemId)>0;
    }
    /**
     * A manual preview explicitly takes only this dish out of a paused batch.
     * A live/diagnostic claim must never be overridden; the remainder stays untouched.
     */
    public void releasePausedItemForManualPreview(long locationId,long itemId) {
        tx.executeWithoutResult(status -> {
            var rows=jdbc.queryForList("SELECT i.id,i.state AS item_state,b.state AS batch_state,b.diagnostic_requested FROM menu_image_batch_item i JOIN menu_image_batch b ON b.id=i.batch_id WHERE b.location_id=? AND i.menu_item_id=? AND (i.state='RUNNING' OR (b.state IN ('RUNNING','PAUSED') AND i.state IN ('PENDING','WAITING'))) FOR UPDATE OF b,i",locationId,itemId);
            for(var row:rows) {
                if(!"PAUSED".equals(row.get("batch_state")) || "RUNNING".equals(row.get("item_state")) || Boolean.TRUE.equals(row.get("diagnostic_requested"))) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,"This item has active batch work. Pause the batch and wait for in-flight images before generating manually.");
                }
            }
            for(var row:rows) {
                jdbc.update("UPDATE menu_image_batch_item SET state='SKIPPED',message='Removed from paused batch for manual preview; apply or retry in item editor',updated_at=now() WHERE id=?",row.get("id"));
            }
        });
    }
    public Map<String,Object> control(long locationId,long id,String action) {
        tx.executeWithoutResult(status->{
            List<String> states=jdbc.queryForList("SELECT state FROM menu_image_batch WHERE id=? AND location_id=? FOR UPDATE",String.class,id,locationId);
            if(states.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Batch not found");
            String state=states.get(0);
            if("pause".equals(action)&&"RUNNING".equals(state)) jdbc.update("UPDATE menu_image_batch SET state='PAUSED',reason='Paused by administrator',updated_at=now() WHERE id=?",id);
            else if("resume".equals(action)&&"PAUSED".equals(state)) jdbc.update("UPDATE menu_image_batch SET state='RUNNING',reason=NULL,diagnostic_requested=false,updated_at=now() WHERE id=?",id);
            else if("probe".equals(action)&&"PAUSED".equals(state)){
                if(jdbc.queryForObject("SELECT count(*) FROM menu_image_batch_item WHERE batch_id=? AND state='RUNNING'",Integer.class,id)>0)throw new ResponseStatusException(HttpStatus.CONFLICT,"An image request is already in progress");
                jdbc.update("UPDATE menu_image_batch SET diagnostic_requested=true,reason='One diagnostic image requested; remaining queue stays paused',updated_at=now() WHERE id=?",id);
            }
            else if("cancel".equals(action)&&List.of("RUNNING","PAUSED").contains(state)){
                jdbc.update("UPDATE menu_image_batch SET state='CANCELLED',diagnostic_requested=false,reason='Cancelled by administrator; in-flight image may finish',updated_at=now() WHERE id=?",id);
                jdbc.update("UPDATE menu_image_batch_item SET state='CANCELLED',message='Cancelled before generation',updated_at=now() WHERE batch_id=? AND state IN ('PENDING','WAITING')",id);
            } else if(!List.of("pause","resume","cancel","probe").contains(action))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unsupported batch action");
        });
        return status(locationId);
    }
    @Scheduled(initialDelay=15000,fixedDelay=5000)
    public void schedule() {
        if(!workerActive.compareAndSet(false,true))return;
        try {executor.execute(()->{try{workOne();}catch(Exception ex){log.error("Menu image batch worker failed",ex);}finally{workerActive.set(false);}});}
        catch(RuntimeException ex){workerActive.set(false);log.warn("Image batch executor unavailable");}
    }
    private Task claim(){
        return tx.execute(status->{
            jdbc.queryForObject("SELECT id FROM menu_image_batch_gate WHERE id=1 FOR UPDATE",Integer.class);
            // An uncertain in-flight request is never replayed after a crash.
            jdbc.update("UPDATE menu_image_batch_item SET state='FAILED',message='Interrupted or uncertain provider result; review before retry',updated_at=now() WHERE state='RUNNING' AND started_at<now()-interval '15 minutes'");
            finishJobs();
            if(jdbc.queryForObject("SELECT count(*) FROM menu_image_batch_item WHERE state='RUNNING'",Integer.class)>0)return null;
            if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT next_request_at<=now() FROM menu_image_batch_gate WHERE id=1",Boolean.class)))return null;
            List<Task> rows=jdbc.query("SELECT i.id,i.batch_id,i.menu_item_id,b.location_id,i.attempts,b.model,b.quality,b.image_size,b.diagnostic_requested FROM menu_image_batch_item i JOIN menu_image_batch b ON b.id=i.batch_id WHERE (b.state='RUNNING' OR (b.state='PAUSED' AND b.diagnostic_requested)) AND i.state IN ('PENDING','WAITING') AND i.next_attempt_at<=now() ORDER BY b.diagnostic_requested DESC,CASE WHEN i.state='WAITING' THEN 0 ELSE 1 END,i.batch_id,i.id LIMIT 1 FOR UPDATE OF b,i SKIP LOCKED",
                (r,n)->new Task(r.getLong(1),r.getLong(2),r.getLong(3),r.getLong(4),r.getInt(5)+1,r.getString(6),r.getString(7),r.getString(8),r.getBoolean(9)));
            if(rows.isEmpty())return null;
            Task t=rows.get(0);
            if(t.diagnostic()) jdbc.update("UPDATE menu_image_batch SET diagnostic_requested=false,reason='One diagnostic attempt in progress; remaining queue paused',updated_at=now() WHERE id=?",t.batchId());
            jdbc.update("UPDATE menu_image_batch_item SET state='RUNNING',attempts=attempts+1,started_at=now(),updated_at=now(),message=NULL WHERE id=?",t.id());
            jdbc.update("UPDATE menu_image_batch_gate SET next_request_at=now()+interval '20 seconds' WHERE id=1");
            return t;
        });
    }
    private void finishJobs(){
        jdbc.update("UPDATE menu_image_batch b SET state='COMPLETED',reason=NULL,updated_at=now() WHERE b.state IN ('RUNNING','PAUSED') AND NOT EXISTS(SELECT 1 FROM menu_image_batch_item i WHERE i.batch_id=b.id AND i.state IN ('PENDING','WAITING','RUNNING'))");
    }
    void workOne(){
        Task t=claim();if(t==null)return;
        try{
            if(!Objects.equals(t.model(),props.getImageModel())||!Objects.equals(t.quality(),props.getImageQuality())||!Objects.equals(t.size(),props.getImageSize())){
                pause(t,"Model configuration changed; cancel and start a new batch.");return;
            }
            List<Map<String,Object>> rows=jdbc.queryForList("SELECT m.name,m.description,m.is_veg,c.name AS category FROM menu_item m LEFT JOIN category c ON c.id=m.category_id WHERE "+ELIGIBLE+" AND m.id=?",t.locationId(),t.itemId());
            if(rows.isEmpty()){terminal(t,"SKIPPED","Item already has an image, was deleted, is processing or is not eligible",null);return;}
            var item=rows.get(0);
            String prompt=prompts.buildFoodImagePrompt((String)item.get("name"),(String)item.get("category"),(Boolean)item.get("is_veg"),(String)item.get("description"));
            byte[] bytes=CategoryImageQuality.requireAcceptable(com.broandbro.qrapp.cost.ImageSpendContext.with(t.locationId(),"MENU_BATCH",t.itemId(),t.batchId(),()->ai.generateImageFromPrompt(prompt,t.size())),false);
            String url=storage.uploadImage(bytes,"locations/menu-images/"+t.locationId(),CategoryImageQuality.detectContentType(bytes));
            tx.executeWithoutResult(status->{
                List<String> state=jdbc.queryForList("SELECT state FROM menu_image_batch_item WHERE id=? FOR UPDATE",String.class,t.id());
                if(state.isEmpty()||!"RUNNING".equals(state.get(0)))return;
                int changed=jdbc.update("UPDATE menu_item m SET image_url=?,ai_generated_image=true,image_generation_status='COMPLETED',image_generation_error=NULL,image_prompt=?,image_prompt_hash=?,image_generation_requested_at=now(),image_generation_completed_at=now(),updated_at=now() WHERE "+ELIGIBLE+" AND m.id=?",url,prompt,prompts.computePromptHash(prompt),t.locationId(),t.itemId());
                terminalInTransaction(t,changed==1?"DONE":"SKIPPED",changed==1?"Generated and applied":"Image or item changed during generation; existing image preserved",changed==1?url:null);
            });
            for(String name:List.of("menu","menuRecommended")){var cache=caches.getCache(name);if(cache!=null)cache.clear();}
        }catch(ImageProviderThrottleException ex){
            if(t.diagnostic()){
                pause(t,ex.getMessage());
                return;
            }
            if(ex.isOperatorAction()){
                tx.executeWithoutResult(status->{
                    jdbc.update("UPDATE menu_image_batch_gate SET next_request_at=greatest(next_request_at,?) WHERE id=1",Timestamp.from(Instant.now().plusSeconds(Math.max(60,ex.getRetrySeconds()))));
                    jdbc.update("UPDATE menu_image_batch SET state='PAUSED',reason=?,updated_at=now() WHERE state='RUNNING'",ex.getMessage());
                    jdbc.update("UPDATE menu_image_batch_item SET state=CASE WHEN EXISTS(SELECT 1 FROM menu_image_batch b WHERE b.id=batch_id AND b.state='CANCELLED') THEN 'CANCELLED' ELSE 'WAITING' END,message=?,updated_at=now() WHERE id=? AND state='RUNNING'",ex.getMessage(),t.id());
                });
            }
            else if(!ex.isLocal()&&t.attempts()>=MAX_RATE_REJECTIONS){
                tx.executeWithoutResult(status->{
                    jdbc.update("UPDATE menu_image_batch_gate SET next_request_at=greatest(next_request_at,?) WHERE id=1",Timestamp.from(Instant.now().plusSeconds(backoffSeconds(t.attempts(),ex.getRetrySeconds()))));
                    terminalInTransaction(t,"FAILED","Rate limit retry budget reached; review before restarting",null);
                });
            }
            else{
                long delay=backoffSeconds(t.attempts(),ex.getRetrySeconds());
                tx.executeWithoutResult(status->{
                    jdbc.update("UPDATE menu_image_batch_gate SET next_request_at=greatest(next_request_at,?) WHERE id=1",Timestamp.from(Instant.now().plusSeconds(delay)));
                    jdbc.update("UPDATE menu_image_batch_item SET state=CASE WHEN EXISTS(SELECT 1 FROM menu_image_batch b WHERE b.id=batch_id AND b.state='CANCELLED') THEN 'CANCELLED' ELSE 'WAITING' END,attempts=greatest(0,attempts-?),next_attempt_at=?,message=?,updated_at=now() WHERE id=? AND state='RUNNING'",ex.isLocal()?1:0,Timestamp.from(Instant.now().plusSeconds(delay)),ex.getMessage(),t.id());
                    finishJobs();
                });
            }
        }catch(Exception ex){
            log.warn("Image batch item {} failed",t.itemId(),ex);
            String detail=ex instanceof com.broandbro.qrapp.exception.OpenAiImageGenerationException && ex.getMessage()!=null && (ex.getMessage().startsWith("OpenAI HTTP ") || ex.getMessage().startsWith("Generated image rejected:") || ex.getMessage().startsWith("Generated category image has an unsupported format"))?ex.getMessage():"Generation, validation or storage failed; review before retry (may have incurred API cost)";
            if(t.diagnostic()) pause(t,detail); else terminal(t,"FAILED",detail,null);
        }
    }
    private void pause(Task t,String reason){
        tx.executeWithoutResult(status->{
            jdbc.update("UPDATE menu_image_batch SET state='PAUSED',reason=?,updated_at=now() WHERE id=? AND state IN ('RUNNING','PAUSED')",reason,t.batchId());
            jdbc.update("UPDATE menu_image_batch_item SET state=CASE WHEN EXISTS(SELECT 1 FROM menu_image_batch b WHERE b.id=batch_id AND b.state='CANCELLED') THEN 'CANCELLED' ELSE 'WAITING' END,message=?,next_attempt_at=now()+interval '60 seconds',updated_at=now() WHERE id=? AND state='RUNNING'",reason,t.id());
        });
    }
    private void terminal(Task t,String state,String message,String url){tx.executeWithoutResult(status->terminalInTransaction(t,state,message,url));}
    private void terminalInTransaction(Task t,String state,String message,String url){
        jdbc.update("UPDATE menu_image_batch_item SET state=?,message=?,image_url=?,updated_at=now() WHERE id=? AND state='RUNNING'",state,message,url,t.id());
        jdbc.update("UPDATE menu_image_batch SET updated_at=now(),reason=CASE WHEN state='PAUSED' AND ? THEN ? ELSE reason END WHERE id=?",t.diagnostic(),"Diagnostic result: "+message,t.batchId());
        finishJobs();
    }
}
