package com.broandbro.qrapp.controller;

import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class OperatingModelDatabaseTest {
    JdbcTemplate root, db;
    String schema;
    @BeforeEach void setup() throws Exception {
        String url=System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root=new JdbcTemplate(new DriverManagerDataSource(url,"postgres","queue_test"));
        schema="operator_test_"+UUID.randomUUID().toString().replace("-","");
        root.execute("CREATE SCHEMA "+schema);
        var ds=new DriverManagerDataSource(url+(url.contains("?")?"&":"?")+"currentSchema="+schema,"postgres","queue_test");
        db=new JdbcTemplate(ds);
        db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY, name TEXT, is_active BOOLEAN)");
        db.execute("CREATE TABLE users(id BIGINT PRIMARY KEY)");
        db.execute("CREATE TABLE orders(id BIGINT PRIMARY KEY,order_number TEXT,location_id BIGINT,created_at TIMESTAMP,status TEXT,payment_status TEXT,pre_order BOOLEAN,grand_total NUMERIC(19,2),tax NUMERIC(19,2),refund_amount NUMERIC(19,2))");
        db.execute("CREATE TABLE order_refunds(id BIGINT PRIMARY KEY,order_id BIGINT)");
        db.execute("CREATE TABLE menu_item(id BIGINT PRIMARY KEY,location_id BIGINT,name TEXT,product_type TEXT DEFAULT 'PREPARED_FOOD',estimated_cost NUMERIC(19,2),tax_profile_id BIGINT,hsn_sac TEXT,product_id BIGINT)");
        db.execute("CREATE TABLE order_item(id BIGSERIAL PRIMARY KEY,order_id BIGINT,item_id BIGINT,quantity INTEGER,cost_price_snapshot NUMERIC(19,2),total_customer_price NUMERIC(19,2),total_tax NUMERIC(19,2),gst_rate NUMERIC(7,4))");
        migration("V178__food_court_operating_models.sql");
        migration("V210__mrp_revenue_share.sql");
        db.execute("INSERT INTO locations VALUES (1,'One',true),(2,'Two',true)");
        db.execute("INSERT INTO food_court_operator(id,legal_name,created_by) VALUES (1,'Operator A','test'),(2,'Operator B','test')");
    }
    void migration(String file) throws Exception {
        try(var in=new ClassPathResource("db/migration/"+file).getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
    }
    @AfterEach void cleanup(){if(root!=null&&schema!=null)root.execute("DROP SCHEMA "+schema+" CASCADE");}
    void agreement(int operator,int app,int space){
        db.update("INSERT INTO location_operating_model_revision(location_id,operating_model,operator_id,platform_commission,space_commission,settlement_cycle,created_by) VALUES (1,'OPERATOR_MANAGED',?,?,?,'WEEKLY','test')",operator,app,space);
    }
    void order(long id,String status,String payment,boolean preOrder){
        db.update("INSERT INTO orders VALUES (?, 'O-'||?,1,now(),?,?,?,105,5,0)",id,id,status,payment,preOrder);
    }
    @Test void newOrdersUseTheOriginalAgreementAndRefundsAreExcluded() {
        order(1,"COMPLETED","PAID",false);
        agreement(1,8,5);
        order(2,"COMPLETED","PAID",false);
        order(3,"COMPLETED","PENDING",false);
        order(4,"COMPLETED","PAID",true);
        agreement(2,10,6);
        order(5,"COMPLETED","PAID",false);
        assertEquals(4,db.queryForObject("SELECT count(*) FROM operating_order_attribution",Integer.class));
        assertEquals(1L,db.queryForObject("SELECT operator_id FROM operating_order_commission_review WHERE order_id=2",Long.class));
        assertEquals(2L,db.queryForObject("SELECT operator_id FROM operating_order_commission_review WHERE order_id=5",Long.class));
        assertEquals(0,new BigDecimal("100").compareTo(db.queryForObject("SELECT eligible_sales FROM operating_order_commission_review WHERE order_id=2",BigDecimal.class)));
        assertEquals(0,new BigDecimal("8").compareTo(db.queryForObject("SELECT round(eligible_sales*platform_commission/100,2) FROM operating_order_commission_review WHERE order_id=2",BigDecimal.class)));
        assertEquals(0,db.queryForObject("SELECT count(eligible_sales) FROM operating_order_commission_review WHERE order_id IN (3,4)",Integer.class));
        db.execute("INSERT INTO order_refunds VALUES (1,2)");
        assertNull(db.queryForObject("SELECT eligible_sales FROM operating_order_commission_review WHERE order_id=2",BigDecimal.class));
    }
    @Test void activeDraftCannotAllocateAnOrderTwice(){
        agreement(1,8,5);
        order(1,"COMPLETED","PAID",false);
        db.execute("INSERT INTO operator_settlement_draft(id,operator_id,location_id,period_from,period_to,gateway_charges,commission_tax,withholding,reconciliation_reference,created_by) VALUES (1,1,1,current_date,current_date,0,0,0,'fixture','test'),(2,1,1,current_date,current_date,0,0,0,'fixture','test')");
        db.execute("INSERT INTO operator_settlement_draft_line SELECT 1,order_id,revision_id,eligible_sales,tax,8,5,false FROM operating_order_commission_review");
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->db.execute("INSERT INTO operator_settlement_draft_line SELECT 2,order_id,revision_id,eligible_sales,tax,8,5,false FROM operating_order_commission_review"));
        db.execute("UPDATE operator_settlement_draft_line SET voided=true WHERE draft_id=1");
        db.execute("INSERT INTO operator_settlement_draft_line SELECT 2,order_id,revision_id,eligible_sales,tax,8,5,false FROM operating_order_commission_review");
        assertEquals(1,db.queryForObject("SELECT count(*) FROM operator_settlement_draft_line WHERE NOT voided",Integer.class));
    }
}
