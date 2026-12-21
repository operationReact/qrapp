package com.broandbro.qrapp.service.ai;
import com.broandbro.qrapp.config.OpenAiProperties;
import com.broandbro.qrapp.exception.ImageProviderThrottleException;
import com.broandbro.qrapp.prompt.FoodImagePromptBuilder;
import com.broandbro.qrapp.storage.ImageStorageService;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.cache.support.NoOpCacheManager;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.assertj.core.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class MenuImageBatchDatabaseTest {
 JdbcTemplate db; JdbcTemplate root; String schema; MenuImageBatchService worker;
 ImageGenerationService ai; ImageStorageService storage;
 @BeforeEach void setup(){
  String url=System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
  var ds0=new DriverManagerDataSource(url,"postgres","queue_test");
  root=new JdbcTemplate(ds0);
  schema="image_batch_"+UUID.randomUUID().toString().replace("-","");
  root.execute("CREATE SCHEMA "+schema);
  var ds=new DriverManagerDataSource(url+(url.contains("?")?"&":"?")+"currentSchema="+schema,"postgres","queue_test");
  db=new JdbcTemplate(ds);
  db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY)");
  db.execute("CREATE TABLE category(id BIGINT PRIMARY KEY,name TEXT)");
  db.execute("CREATE TABLE menu_item(id BIGINT PRIMARY KEY,location_id BIGINT,category_id BIGINT,name TEXT,description TEXT,is_veg BOOLEAN,is_deleted BOOLEAN DEFAULT FALSE,product_id BIGINT,product_type TEXT DEFAULT 'PREPARED_FOOD',image_url TEXT,image_generation_status TEXT,ai_generated_image BOOLEAN,image_generation_error TEXT,image_prompt TEXT,image_prompt_hash TEXT,image_generation_requested_at TIMESTAMPTZ,image_generation_completed_at TIMESTAMPTZ,updated_at TIMESTAMPTZ)");
  new ResourceDatabasePopulator(new ClassPathResource("db/migration/V172__menu_image_batch_queue.sql"),new ClassPathResource("db/migration/V173__image_spend_ledger.sql"),new ClassPathResource("db/migration/V174__image_batch_single_probe.sql")).execute(ds);
  db.execute("INSERT INTO locations VALUES (1),(2)");
  db.execute("INSERT INTO menu_item(id,location_id,name,is_veg) VALUES (1,1,'Dosa',true),(2,1,'Idli',true),(3,2,'Juice',true),(4,1,'Existing photo',true),(5,1,'Packaged',true)");
  db.execute("UPDATE menu_item SET image_url='original' WHERE id=4");
  db.execute("UPDATE menu_item SET product_type='RETAIL_PRODUCT' WHERE id=5");
  ai=mock(ImageGenerationService.class);storage=mock(ImageStorageService.class);
  worker=new MenuImageBatchService(db,new DataSourceTransactionManager(ds),ai,new FoodImagePromptBuilder(),storage,new OpenAiProperties(),new NoOpCacheManager(),Runnable::run);
 }
 @AfterEach void cleanup(){if(root!=null&&schema!=null)root.execute("DROP SCHEMA "+schema+" CASCADE");}
 long id(Map<String,Object> snapshot){return ((Number)((Map<?,?>)snapshot.get("job")).get("id")).longValue();}
 String state(long item){return db.queryForObject("SELECT state FROM menu_image_batch_item WHERE menu_item_id=? ORDER BY id DESC LIMIT 1",String.class,item);}
 void releaseGate(){db.execute("UPDATE menu_image_batch_gate SET next_request_at=now()-interval '1 second'");db.execute("UPDATE menu_image_batch_item SET next_attempt_at=now()-interval '1 second' WHERE state='WAITING'");}
 byte[] photo()throws Exception{var img=new BufferedImage(256,256,BufferedImage.TYPE_INT_RGB);for(int y=0;y<256;y++)for(int x=0;x<256;x++)img.setRGB(x,y,x<128?Color.WHITE.getRGB():Color.ORANGE.getRGB());var out=new ByteArrayOutputStream();ImageIO.write(img,"png",out);return out.toByteArray();}
 @Test void duplicateStartIsIdempotentAndExistingImagesArePreserved()throws Exception{
  var first=worker.start(1,1000);assertThat(first.get("eligible")).isEqualTo(2);assertThat(first.get("excludedRetail")).isEqualTo(1);
  assertThat(id(worker.start(1,1000))).isEqualTo(id(first));
  when(ai.generateImageFromPrompt(anyString(),eq("1024x1024"))).thenReturn(photo());
  when(storage.uploadImage(any(),eq("locations/menu-images/1"),eq("image/png"))).thenReturn("new-photo");
  worker.workOne();assertThat(state(1)).isEqualTo("DONE");
  worker.workOne();assertThat(state(2)).isEqualTo("PENDING");
  db.execute("UPDATE menu_item SET image_url='manual' WHERE id=2");releaseGate();worker.workOne();
  assertThat(state(2)).isEqualTo("SKIPPED");
  assertThat(db.queryForObject("SELECT image_url FROM menu_item WHERE id=2",String.class)).isEqualTo("manual");
  assertThat(db.queryForObject("SELECT image_url FROM menu_item WHERE id=4",String.class)).isEqualTo("original");
  verify(ai,times(1)).generateImageFromPrompt(anyString(),anyString());
 }
 @Test void temporaryThrottleWaitsAndQuotaPausesAllLocations(){
  long batch=id(worker.start(1,100));worker.start(2,100);
  when(ai.generateImageFromPrompt(anyString(),anyString())).thenThrow(new ImageProviderThrottleException("Rate limited",90,false,false))
      .thenThrow(new ImageProviderThrottleException("Quota",60,true,false));
  worker.workOne();assertThat(state(1)).isEqualTo("WAITING");
  worker.workOne();verify(ai,times(1)).generateImageFromPrompt(anyString(),anyString());
  releaseGate();worker.workOne();
  assertThat(db.queryForObject("SELECT state FROM menu_image_batch WHERE id=?",String.class,batch)).isEqualTo("PAUSED");
  assertThat(db.queryForObject("SELECT count(*) FROM menu_image_batch WHERE state='PAUSED'",Integer.class)).isEqualTo(2);
  worker.control(1,batch,"cancel");assertThat(state(1)).isEqualTo("CANCELLED");assertThat(state(2)).isEqualTo("CANCELLED");
 }
 @Test void diagnosticAttemptsOnlyOneImageAndLeavesQueuePaused(){
  long batch=id(worker.start(1,100));worker.control(1,batch,"pause");
  when(ai.generateImageFromPrompt(anyString(),anyString())).thenThrow(new ImageProviderThrottleException("OpenAI HTTP 403 · denied",60,true,false));
  worker.control(1,batch,"probe");worker.workOne();releaseGate();worker.workOne();
  verify(ai,times(1)).generateImageFromPrompt(anyString(),anyString());
  assertThat(state(1)).isEqualTo("WAITING");assertThat(state(2)).isEqualTo("PENDING");
  assertThat(db.queryForObject("SELECT state FROM menu_image_batch WHERE id=?",String.class,batch)).isEqualTo("PAUSED");
  assertThat(db.queryForObject("SELECT reason FROM menu_image_batch WHERE id=?",String.class,batch)).contains("HTTP 403");
 }
 @Test void manualPreviewReleasesOnlySelectedPausedItemAndNeverDispatches() {
  long batch=id(worker.start(1,100));
  assertThatThrownBy(()->worker.releasePausedItemForManualPreview(1,1)).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
  worker.control(1,batch,"pause");
  worker.releasePausedItemForManualPreview(2,1);
  assertThat(state(1)).isEqualTo("PENDING");
  worker.releasePausedItemForManualPreview(1,1);
  assertThat(state(1)).isEqualTo("SKIPPED");
  assertThat(state(2)).isEqualTo("PENDING");
  assertThat(db.queryForObject("SELECT state FROM menu_image_batch WHERE id=?",String.class,batch)).isEqualTo("PAUSED");
  worker.control(1,batch,"probe");
  assertThatThrownBy(()->worker.releasePausedItemForManualPreview(1,2)).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
  assertThat(state(2)).isEqualTo("PENDING");
  verifyNoInteractions(ai,storage);
 }
 @Test void interruptedAttemptIsNotAutomaticallyReplayed(){
  worker.start(1,100);db.execute("UPDATE menu_image_batch_item SET state='RUNNING',started_at=now()-interval '16 minutes' WHERE menu_item_id=1");
  when(ai.generateImageFromPrompt(anyString(),anyString())).thenThrow(new RuntimeException("network timeout"));
  worker.workOne();assertThat(state(1)).isEqualTo("FAILED");assertThat(state(2)).isEqualTo("FAILED");
  verify(ai,times(1)).generateImageFromPrompt(anyString(),anyString());
 }
}
