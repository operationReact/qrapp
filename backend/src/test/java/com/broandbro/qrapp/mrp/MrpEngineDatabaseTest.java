package com.broandbro.qrapp.mrp;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.OrderItem;
import com.broandbro.qrapp.entity.Product;
import com.broandbro.qrapp.time.BusinessTime;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.server.ResponseStatusException;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class MrpEngineDatabaseTest {
    JdbcTemplate root,db;
    String schema;
    MrpSaleLedger ledger;
    final LocalDate day=BusinessTime.today();

    @BeforeEach void setup() throws Exception {
        String url=System.getenv("MENU_IMAGE_BATCH_TEST_JDBC_URL");
        root=new JdbcTemplate(new DriverManagerDataSource(url,"postgres","queue_test"));
        schema="mrp_"+UUID.randomUUID().toString().replace("-","");
        root.execute("CREATE SCHEMA "+schema);
        db=new JdbcTemplate(new DriverManagerDataSource(url+(url.contains("?")?"&":"?")+"currentSchema="+schema,"postgres","queue_test"));
        db.execute("CREATE TABLE locations(id BIGINT PRIMARY KEY)");
        db.execute("CREATE TABLE product_master(id BIGINT PRIMARY KEY,name TEXT,tax_profile_id BIGINT,hsn_sac TEXT)");
        db.execute("CREATE TABLE location_product(id BIGINT PRIMARY KEY,location_id BIGINT,product_id BIGINT)");
        db.execute("CREATE TABLE product_inventory(location_product_id BIGINT PRIMARY KEY,available_quantity BIGINT)");
        db.execute("CREATE TABLE menu_item(id BIGINT PRIMARY KEY,name TEXT,product_type TEXT)");
        db.execute("CREATE TABLE orders(id BIGINT PRIMARY KEY,order_number TEXT,location_id BIGINT,created_at TIMESTAMP,status TEXT,payment_status TEXT,pre_order BOOLEAN,refund_amount NUMERIC)");
        db.execute("CREATE TABLE order_item(id BIGINT PRIMARY KEY,order_id BIGINT,item_id BIGINT,quantity INT,total_customer_price NUMERIC,total_tax NUMERIC,taxable_amount NUMERIC)");
        db.execute("CREATE TABLE order_refunds(id BIGINT PRIMARY KEY,order_id BIGINT)");
        try(var in=new ClassPathResource("db/migration/V210__mrp_purchase_margin_engine.sql").getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
        try(var in=new ClassPathResource("db/migration/V211__mrp_gst_reconciliation.sql").getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
        db.execute("INSERT INTO locations VALUES(1),(2)");
        db.execute("INSERT INTO product_master VALUES(1,'Biscuit',1,'1905')");
        db.execute("INSERT INTO location_product VALUES(1,1,1)");
        db.execute("INSERT INTO product_inventory VALUES(1,9)");
        db.execute("INSERT INTO menu_item VALUES(1,'Biscuit','RETAIL_PRODUCT')");
        db.update("INSERT INTO orders VALUES(1,'O1',1,?,'COMPLETED','PAID',false,0)",day.atTime(12,0));
        db.execute("INSERT INTO order_item VALUES(1,1,1,1,100,4.76,95.24)");
        db.update("INSERT INTO mrp_purchase_receipt(id,location_id,supplier,invoice_number,invoice_date,invoice_total,created_by) VALUES(1,1,'Supplier','I1',?,800,1)",day);
        db.update("INSERT INTO mrp_purchase_batch(id,receipt_id,location_product_id,batch_code,expiry_date,quantity,remaining,gross_cost,input_tax,hsn) VALUES(1,1,1,'B1',?,10,10,800,38.10,'1905')",day.plusDays(10));
        db.update("INSERT INTO mrp_margin_terms VALUES(1,?,75,15,10,'Agreement',1,now())",day);
        ledger=new MrpSaleLedger(db,mock(EntityManager.class),mock(MrpPurchaseService.class));
    }
    @AfterEach void cleanup(){if(root!=null&&schema!=null)root.execute("DROP SCHEMA "+schema+" CASCADE");}
    void capture() {
        var product=new Product();product.setId(1L);
        var location=new Location();location.setId(1L);
        var menu=new MenuItem();menu.setCatalogProduct(product);menu.setLocation(location);
        var item=new OrderItem();item.setId(1L);item.setQuantity(1);item.setTaxProfileId(1L);item.setHsnSac("1905");
        item.setTaxableAmount(new BigDecimal("95.24"));item.setTotalTax(new BigDecimal("4.76"));
        ledger.capture(menu,item);
    }
    Map<String,Object> report(){return ledger.report(null,1L,day,day).get(0);}
    static void money(String expected,Object actual){assertEquals(0,new BigDecimal(expected).compareTo((BigDecimal)actual));}
    @Test void pendingCreditHeldThenMarginDistributedAndRefundExcluded(){
        capture();assertEquals("ITC REVIEW",report().get("status"));assertNull(report().get("margin"));
        db.execute("UPDATE mrp_purchase_batch SET itc_status='ELIGIBLE'");
        var row=report();money("19.05",row.get("margin"));money("2.86",row.get("venueShare"));money("1.91",row.get("platformShare"));money("14.28",row.get("operatorShare"));
        db.execute("INSERT INTO order_refunds VALUES(1,1)");
        assertTrue(ledger.report(null,1L,day,day).isEmpty());
        ledger.reverse(1L);ledger.reverse(1L);
        assertEquals(10L,db.queryForObject("SELECT remaining FROM mrp_purchase_batch",Long.class));
    }
    @Test void unknownOpeningStockDoesNotInventMargin(){
        db.execute("UPDATE product_inventory SET available_quantity=12");
        capture();assertEquals("STOCK REVIEW",report().get("status"));assertNull(report().get("margin"));assertNull(report().get("platformShare"));
    }
    @Test void missingTermsDoNotInventShares(){
        capture();db.execute("UPDATE mrp_purchase_batch SET itc_status='INELIGIBLE'");db.execute("DELETE FROM mrp_margin_terms");
        var row=report();money("15.24",row.get("margin"));assertNull(row.get("operatorShare"));assertNull(row.get("platformShare"));
    }
    @Test void statementMatchesAndPersistsWithoutApprovingCredit() throws Exception {
        String buyer="36ABCDE1234F1Z5",supplier="36PQRSX1234F1Z9";
        db.update("UPDATE mrp_purchase_receipt SET buyer_gstin=?, supplier_gstin=?",buyer,supplier);
        var purchases=mock(MrpPurchaseService.class);
        var actor=new com.broandbro.qrapp.entity.User();actor.setId(1L);
        when(purchases.actor(null,1L)).thenReturn(actor);
        var accounting=new MrpAccountingService(db,purchases,ledger,new com.fasterxml.jackson.databind.ObjectMapper());
        String input=String.join(",",MrpAccountingService.HEADERS)+"\n"+buyer+","+supplier+",I1,"+day+",800,38.10,AVAILABLE\n";
        String month=java.time.YearMonth.from(day).toString();
        var snapshot=accounting.reconcile(null,1L,buyer,month,input.getBytes(StandardCharsets.UTF_8));
        assertEquals("MATCHED_REVIEW_REQUIRED",snapshot.rows().get(0).get("status"));
        assertEquals(snapshot.id(),accounting.latest(null,1L,buyer,month).id());
        assertNull(accounting.latest(null,2L,buyer,month).id());
        assertEquals("PENDING",db.queryForObject("SELECT itc_status FROM mrp_purchase_batch",String.class));
        String csv=new String(accounting.export(null,1L,day,day,"purchases"),StandardCharsets.UTF_8);
        assertTrue(csv.contains("Biscuit"));assertTrue(csv.contains("38.10"));
        assertFalse(new String(accounting.export(null,2L,day,day,"purchases"),StandardCharsets.UTF_8).contains("Biscuit"));
        var changed=accounting.reconcile(null,1L,buyer,month,input.replace("38.10","38.00").getBytes(StandardCharsets.UTF_8));
        assertEquals("AMOUNT_MISMATCH",changed.rows().get(0).get("status"));
        assertEquals("NOT_IN_UPLOAD",accounting.reconcile(null,1L,buyer,month,(String.join(",",MrpAccountingService.HEADERS)+"\n").getBytes(StandardCharsets.UTF_8)).rows().get(0).get("status"));
    }
}
