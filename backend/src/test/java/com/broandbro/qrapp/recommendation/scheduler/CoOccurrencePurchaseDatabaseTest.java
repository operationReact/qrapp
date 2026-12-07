package com.broandbro.qrapp.recommendation.scheduler;

import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.util.*;
import java.sql.Date;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class CoOccurrencePurchaseDatabaseTest {
    JdbcTemplate root, db;
    String schema;
    @BeforeEach void setup() {
        String url=System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root=new JdbcTemplate(new DriverManagerDataSource(url,"postgres","queue_test"));
        schema="rec_learning_"+UUID.randomUUID().toString().replace("-","");
        root.execute("CREATE SCHEMA "+schema);
        db=new JdbcTemplate(new DriverManagerDataSource(url+(url.contains("?")?"&":"?")+"currentSchema="+schema,"postgres","queue_test"));
        db.execute("CREATE TABLE orders(id bigint PRIMARY KEY,location_id bigint,created_at timestamp,status text,payment_status text,cancelled_at timestamp,refund_amount numeric,refund_status text)");
        db.execute("CREATE TABLE menu_item(id bigint PRIMARY KEY,location_id bigint,is_deleted boolean NOT NULL DEFAULT false)");
        db.execute("CREATE TABLE order_item(order_id bigint,item_id bigint)");
        db.execute("INSERT INTO menu_item(id,location_id) VALUES (1,1),(2,1),(3,1),(4,2),(5,2)");
        db.execute("INSERT INTO menu_item VALUES (6,1,true)");
    }
    @AfterEach void cleanup(){if(root!=null&&schema!=null)root.execute("DROP SCHEMA "+schema+" CASCADE");}
    void order(int id,int location,String status,String paid,String refund,int... items){
        db.update("INSERT INTO orders(id,location_id,created_at,status,payment_status,refund_status) VALUES (?,?,TIMESTAMP '2026-12-01 12:00:00',?,?,?)",id,location,status,paid,refund);
        for(int item:items)db.update("INSERT INTO order_item VALUES (?,?)",id,item);
    }
    List<Map<String,Object>> pairs() {
        return new NamedParameterJdbcTemplate(db).queryForList(CoOccurrenceScheduler.PURCHASE_PAIRS_SQL,
                Map.of("since",Date.valueOf("2026-09-01"),"minCoCount",5));
    }
    long n(Map<String,Object> row,String key){return ((Number)row.get(key)).longValue();}
    @Test void countsUniquePaidFulfilledOrdersAndLocationPopulation(){
        for(int i=1;i<=5;i++)order(i,1,"COMPLETED","PAID",null,1,1,2,2,6,4);
        order(6,1,"DELIVERED","PAID",null,1);
        order(7,1,"COMPLETED","PAID",null,3);
        order(8,1,"CANCELLED","PAID",null,1,2);
        order(9,1,"COMPLETED","PENDING",null,1,2);
        order(10,1,"COMPLETED","PAID","REFUNDED",1,2);
        order(11,1,"COMPLETED","PAID",null,1,2);
        db.update("UPDATE orders SET refund_amount=10 WHERE id=11");
        order(12,1,"COMPLETED","PAID",null,1,2);
        db.update("UPDATE orders SET cancelled_at=created_at WHERE id=12");
        order(13,1,"COMPLETED","PAID",null,1,2);
        db.update("UPDATE orders SET created_at=TIMESTAMP '2026-08-01' WHERE id=13");
        for(int i=20;i<25;i++)order(i,2,"COMPLETED","PAID",null,4,5);
        order(25,2,"DELIVERED","PAID",null,5);
        var result=pairs();
        assertEquals(2,result.size());
        var first=result.get(0);
        assertEquals(1,n(first,"item_a"));assertEquals(2,n(first,"item_b"));
        // Both repeated lines, cancelled/unpaid/refunded sales and deleted/foreign products excluded.
        assertEquals(5,n(first,"co_count"));
        var counts=new NamedParameterJdbcTemplate(db).query(CoOccurrenceScheduler.PURCHASE_PAIRS_SQL,
          Map.of("since",Date.valueOf("2026-09-01"),"minCoCount",5),
          (rs,index)->List.of(rs.getLong(1),rs.getLong(2),rs.getLong(3),rs.getLong(4),rs.getLong(5),rs.getLong(6)));
        assertEquals(List.of(List.of(1L,2L,5L,6L,5L,7L),List.of(4L,5L,5L,5L,6L,6L)),counts);
    }
    @Test void duplicateLinesCannotMakeOneOrderMeetFivePurchaseThreshold(){
        order(1,1,"COMPLETED","PAID",null,1,1,1,2,2,2);
        assertTrue(pairs().isEmpty());
    }
}
