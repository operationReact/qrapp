package com.broandbro.qrapp.recommendation.repository;

import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.math.BigDecimal;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class PaidRecommendationAttributionDatabaseTest {
    JdbcTemplate root,db;
    String schema;
    @BeforeEach void setup(){
        String url=System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root=new JdbcTemplate(new DriverManagerDataSource(url,"postgres","queue_test"));
        schema="rec_attribution_"+UUID.randomUUID().toString().replace("-","");
        root.execute("CREATE SCHEMA "+schema);
        db=new JdbcTemplate(new DriverManagerDataSource(url+(url.contains("?")?"&":"?")+"currentSchema="+schema,"postgres","queue_test"));
        db.execute("CREATE TABLE orders(id bigint PRIMARY KEY,location_id bigint,user_id bigint,created_at timestamp,status text,payment_status text,cancelled_at timestamp,refund_amount numeric,refund_status text)");
        db.execute("CREATE TABLE order_item(id bigserial PRIMARY KEY,order_id bigint,item_id bigint,quantity int,taxable_amount numeric(19,2),recommendation_reference varchar(36))");
        db.execute("CREATE TABLE rec_interaction(id bigserial PRIMARY KEY,restaurant_id bigint,customer_id bigint,source_item_id bigint,recommended_item_id bigint,interaction_type text,session_id text,created_at timestamptz)");
    }
    @AfterEach void cleanup(){if(root!=null&&schema!=null)root.execute("DROP SCHEMA "+schema+" CASCADE");}
    String ref(int number){return String.format("00000000-0000-4000-8000-%012d",number);}
    void accepted(int location,int customer,int source,int target,int token,String time){
        db.update("INSERT INTO rec_interaction(restaurant_id,customer_id,source_item_id,recommended_item_id,interaction_type,session_id,created_at) VALUES (?,?,?,?,'ACCEPTED',?,CAST(? AS timestamptz))",location,customer,source,target,"rec-v1:"+ref(token),time);
    }
    void order(int id,int location,Integer customer,String status,String payment,int token,int source,int target,int quantity,String net){
        db.update("INSERT INTO orders(id,location_id,user_id,created_at,status,payment_status) VALUES (?,?,?,TIMESTAMP '2026-12-08 12:00:00',?,?)",id,location,customer,status,payment);
        if(source>0)db.update("INSERT INTO order_item(order_id,item_id,quantity,taxable_amount) VALUES (?,?,1,100)",id,source);
        db.update("INSERT INTO order_item(order_id,item_id,quantity,taxable_amount,recommendation_reference) VALUES (?,?,?,?,?)",id,target,quantity,new BigDecimal(net),token==0?null:ref(token));
    }
    Map<String,Object> totals(long location){
        return new NamedParameterJdbcTemplate(db).queryForMap(RecommendationInteractionRepository.PAID_ATTRIBUTION_SQL,Map.of("restaurantId",location));
    }
    void verifyTotals(long location,long orders,long units,String revenue){
        var result=totals(location);
        assertEquals(orders,((Number)result.get("paidOrders")).longValue());
        assertEquals(units,((Number)result.get("paidUnits")).longValue());
        assertEquals(0,new BigDecimal(revenue).compareTo((BigDecimal)result.get("attributedNetRevenue")));
    }
    @Test void countsOneDiscountedUnitPerReferenceAndNeverDoubleCountsRetries(){
        String time="2026-12-08T06:00:00Z";
        accepted(1,7,11,12,1,time);accepted(1,7,11,12,1,time);
        order(1,1,7,"COMPLETED","PAID",1,11,12,3,"60.00");
        order(2,1,7,"DELIVERED","PAID",1,11,12,1,"30.00");
        accepted(1,7,11,13,2,time);
        db.update("INSERT INTO order_item(order_id,item_id,quantity,taxable_amount,recommendation_reference) VALUES (1,13,1,15,?)",ref(2));
        verifyTotals(1,1,2,"35.00");
        db.update("UPDATE orders SET refund_status='REFUNDED',refund_amount=100 WHERE id=1");
        verifyTotals(1,1,1,"30.00");
    }
    @Test void excludesUnpaidUnfulfilledRefundedAndUnlinkedOrMismatchedPurchases(){
        String time="2026-12-08T06:00:00Z";
        for(int i=1;i<=13;i++)accepted(1,7,11,12,i,time);
        order(1,1,7,"COMPLETED","PENDING",1,11,12,1,"20");
        order(2,1,7,"READY","PAID",2,11,12,1,"20");
        order(3,1,7,"CANCELLED","PAID",3,11,12,1,"20");
        order(4,1,7,"COMPLETED","PAID",4,11,12,1,"20");
        db.update("UPDATE orders SET refund_amount=1 WHERE id=4");
        order(5,1,8,"COMPLETED","PAID",5,11,12,1,"20");
        order(6,2,7,"COMPLETED","PAID",6,11,12,1,"20");
        order(7,1,7,"COMPLETED","PAID",7,11,13,1,"20");
        order(8,1,7,"COMPLETED","PAID",8,0,12,1,"20");
        order(9,1,7,"COMPLETED","PAID",0,11,12,1,"20");
        order(10,1,null,"COMPLETED","PAID",10,11,12,1,"20");
        order(11,1,7,"COMPLETED","PAID",11,11,12,1,"20");
        db.update("UPDATE rec_interaction SET created_at=TIMESTAMPTZ '2026-12-06 06:00:00+00' WHERE session_id=?","rec-v1:"+ref(11));
        order(12,1,7,"COMPLETED","PAID",12,11,12,1,"20");
        db.update("UPDATE rec_interaction SET created_at=TIMESTAMPTZ '2026-12-08 07:00:00+00' WHERE session_id=?","rec-v1:"+ref(12));
        order(13,1,7,"COMPLETED","PAID",13,11,12,1,"20");
        db.update("UPDATE orders SET cancelled_at=created_at WHERE id=13");
        accepted(2,9,21,22,14,time);
        order(14,2,9,"COMPLETED","PAID",14,21,22,1,"18.50");
        verifyTotals(1,0,0,"0");verifyTotals(2,1,1,"18.50");
    }
}
