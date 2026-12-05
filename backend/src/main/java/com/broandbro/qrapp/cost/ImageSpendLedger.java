package com.broandbro.qrapp.cost;
import com.broandbro.qrapp.dto.openai.OpenAiImageResponse;
import com.broandbro.qrapp.service.ai.MenuImageBatchService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import java.math.BigDecimal;
@Service
@Slf4j
public class ImageSpendLedger {
 private final JdbcTemplate db;private final TransactionTemplate tx;
 public ImageSpendLedger(JdbcTemplate db,PlatformTransactionManager manager){this.db=db;this.tx=new TransactionTemplate(manager);tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);}
 public long begin(String model,String quality,String size){
  var s=ImageSpendContext.current();
  return tx.execute(status->db.queryForObject("INSERT INTO image_spend_event(location_id,operation,subject_id,batch_id,model,quality,image_size,state) VALUES(?,?,?,?,?,?,?,'STARTED') RETURNING id",Long.class,s.locationId(),s.operation(),s.subjectId(),s.batchId(),model,quality,size));
 }
 public static BigDecimal outputEstimate(String model,String quality,String size,int outputs){var unit=MenuImageBatchService.estimateUnit(model,quality,size);return unit==null||outputs<1?null:unit.multiply(BigDecimal.valueOf(outputs));}
 public void response(long id,String model,String quality,String size,OpenAiImageResponse r){
  if(r==null)return;
  var u=r.getUsage();var detail=u==null?null:u.getInputTokensDetails();
  var estimate=outputEstimate(model,quality,size,r.getData()==null?0:r.getData().size());
  try{tx.executeWithoutResult(s->db.update("UPDATE image_spend_event SET state='RESPONDED',input_tokens=?,output_tokens=?,total_tokens=?,text_input_tokens=?,image_input_tokens=?,output_estimate_usd=?,finished_at=now() WHERE id=? AND state='STARTED'",u==null?null:u.getInputTokens(),u==null?null:u.getOutputTokens(),u==null?null:u.getTotalTokens(),detail==null?null:detail.getTextTokens(),detail==null?null:detail.getImageTokens(),estimate,id));}
  catch(RuntimeException e){log.error("Image usage persistence failed for event {}",id,e);}
 }
 public void finishUnresolved(long id,boolean rejected){
  if(id<1)return;
  try{tx.executeWithoutResult(s->db.update("UPDATE image_spend_event SET state=?,finished_at=now() WHERE id=? AND state='STARTED'",rejected?"REJECTED":"UNKNOWN",id));}
  catch(RuntimeException e){log.error("Image usage finalization failed for event {}",id,e);}
 }
}
