package com.broandbro.qrapp.mrp;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.OrderItem;
import com.broandbro.qrapp.entity.Product;
import com.broandbro.qrapp.service.ProductCatalogService;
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
        db.execute("CREATE TABLE operator_product_credit(order_item_id BIGINT PRIMARY KEY,share_percent NUMERIC,unit_amount NUMERIC)");
        try(var in=new ClassPathResource("db/migration/V210__mrp_purchase_margin_engine.sql").getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
        try(var in=new ClassPathResource("db/migration/V211__mrp_gst_reconciliation.sql").getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
        db.execute("CREATE TABLE tax_profile(id BIGSERIAL PRIMARY KEY,code TEXT UNIQUE,name TEXT,tax_type TEXT,gst_rate NUMERIC,cgst_rate NUMERIC,sgst_rate NUMERIC,igst_rate NUMERIC,active BOOLEAN,effective_from DATE,itc_eligible BOOLEAN)");
        db.execute("INSERT INTO tax_profile(code,gst_rate,active) VALUES('GST_5_INTRA',5,true)");
        db.execute("CREATE TABLE invoice_configurations(id BIGINT,gstin TEXT)");
        db.execute("CREATE TABLE location_operating_model_revision(id BIGINT,location_id BIGINT,operating_model TEXT)");
        try(var in=new ClassPathResource("db/migration/V213__mrp_engine_corrections.sql").getInputStream()){db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));}
        db.execute("ALTER TABLE mrp_purchase_receipt ADD COLUMN expense_id BIGINT");
        db.execute("CREATE TABLE supplier_payment(id BIGINT,voided_at TIMESTAMPTZ)");
        db.execute("CREATE TABLE supplier_payment_part(payment_id BIGINT,receipt_id BIGINT)");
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
        db.execute("SELECT setval('mrp_purchase_receipt_id_seq',100),setval('mrp_purchase_batch_id_seq',100)");
        ledger=new MrpSaleLedger(db,mock(EntityManager.class),mock(MrpPurchaseService.class),new MrpBatchBook(db));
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
        db.execute("INSERT INTO operator_product_credit VALUES(1,20,3.81)"); // decided for this product, so the old rule no longer applies
        row=report();money("3.81",row.get("operatorShare"));money("15.24",row.get("platformShare"));assertNull(row.get("venueShare"));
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

    final String ours="36ABCDE1234F1Z5",theirs="36PQRSX1234F1Z9";
    ProductCatalogService catalog=mock(ProductCatalogService.class);
    MrpPurchaseService purchases(){
        var actor=new com.broandbro.qrapp.entity.User();actor.setId(7L);
        var users=mock(com.broandbro.qrapp.service.UserService.class);
        when(users.findByPhone("9")).thenReturn(java.util.Optional.of(actor));
        when(catalog.recordMovement(any(),any(),any())).thenAnswer(call->{
            com.broandbro.qrapp.dto.ProductInventoryMovementRequest m=call.getArgument(1);
            db.update("UPDATE product_inventory SET available_quantity=available_quantity+? WHERE location_product_id=(SELECT id FROM location_product WHERE product_id=? AND location_id=?)",
                "REDUCE_STOCK".equals(m.getMovementType())?-m.getQuantity():m.getQuantity(),call.getArgument(0),m.getLocationId());
            return null;
        });
        return new MrpPurchaseService(db,users,mock(com.broandbro.qrapp.service.LocationAccessService.class),catalog);
    }
    final org.springframework.security.core.Authentication auth=new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("9","x");
    MrpPurchaseService.Receipt bill(String number,String buyer,Boolean onShelf){
        return new MrpPurchaseService.Receipt("Metro",theirs,buyer,number,day,new BigDecimal("871.00"),
            List.of(new MrpPurchaseService.Line(1L,null,null,24L,new BigDecimal("816.00"),new BigDecimal("233.14"),"2202",new BigDecimal("40"))),new BigDecimal("55.40"),new BigDecimal("2.64"),onShelf);
    }
    long stock(){return db.queryForObject("SELECT available_quantity FROM product_inventory WHERE location_product_id=1",Long.class);}
    Map<String,Object> batch(Object receipt){return db.queryForMap("SELECT * FROM mrp_purchase_batch WHERE receipt_id=?",receipt);}
    void status(String code,org.junit.jupiter.api.function.Executable action){assertEquals(code,assertThrows(ResponseStatusException.class,action).getReason());}

    @Test void stockThatWasLostDoesNotBlockLaterSales(){
        // Ten on the bill, but only four are left on the shelf before this sale.
        db.execute("UPDATE product_inventory SET available_quantity=3");
        capture();
        assertEquals("ITC REVIEW",report().get("status"));
        var row=db.queryForMap("SELECT remaining,written_off FROM mrp_purchase_batch");
        assertEquals(3L,row.get("remaining"));assertEquals(6L,row.get("written_off"));
        ledger.reverse(1L);
        assertEquals(4L,db.queryForObject("SELECT remaining FROM mrp_purchase_batch",Long.class));
    }
    @Test void oneExpiredBatchDoesNotBlockTheFreshOne(){
        db.update("INSERT INTO mrp_purchase_batch(id,receipt_id,location_product_id,batch_code,expiry_date,quantity,remaining,gross_cost,input_tax,hsn,itc_status) VALUES(2,1,1,'OLD',?,2,2,100,0,'1905','INELIGIBLE')",day.minusDays(1));
        db.execute("UPDATE product_inventory SET available_quantity=11");
        db.execute("UPDATE mrp_purchase_batch SET itc_status='ELIGIBLE' WHERE id=1");
        capture();
        money("19.05",report().get("margin"));
        assertEquals(2L,db.queryForObject("SELECT remaining FROM mrp_purchase_batch WHERE id=2",Long.class));
    }
    @Test void aBillInOurNameWaitsForReviewAndSetsTheCostWithoutGst(){
        db.update("INSERT INTO invoice_configurations VALUES(1,?)",ours);
        var service=purchases();
        Object id=service.receive(auth,1L,bill("M1",ours,null),null).get("id");
        assertEquals(33L,stock());assertEquals("PENDING",batch(id).get("itc_status"));
        verify(catalog).applyPurchase(1L,1L,new BigDecimal("24.29"),"2202",new BigDecimal("40"),auth);
        Long batch=(Long)batch(id).get("id");
        service.review(auth,1L,batch,new MrpPurchaseService.Review("ELIGIBLE","In 2B"));
        service.review(auth,1L,batch,new MrpPurchaseService.Review("INELIGIBLE","Supplier withdrew it"));
        assertEquals(2,db.queryForObject("SELECT count(*) FROM mrp_itc_review",Integer.class));
        status("itc_review_not_available",()->service.review(auth,1L,batch,new MrpPurchaseService.Review("INELIGIBLE","again")));
        // The same supplier bill can't be claimed a second time from another location.
        status("purchase_already_recorded",()->service.receive(auth,2L,bill("m1",ours,null),null));
    }
    @Test void aBillWithoutOurGstNumberIsFullCostAndCanNeverBeClaimed(){
        db.update("INSERT INTO invoice_configurations VALUES(1,?)",ours);
        var service=purchases();
        Object id=service.receive(auth,1L,bill("D1",null,null),null).get("id");
        assertEquals("INELIGIBLE",batch(id).get("itc_status"));
        verify(catalog).applyPurchase(1L,1L,new BigDecimal("34.00"),"2202",new BigDecimal("40"),auth);
        status("bill_not_claimable",()->service.review(auth,1L,(Long)batch(id).get("id"),new MrpPurchaseService.Review("ELIGIBLE","try")));
        Object other=service.receive(auth,1L,bill("D2","36AAAAA1111A1Z1",null),null).get("id");
        assertEquals("INELIGIBLE",batch(other).get("itc_status"));
    }
    @Test void aWrongPurchaseIsUndoneOnceAndCanBeEnteredAgain(){
        var service=purchases();
        Long id=(Long)service.receive(auth,1L,bill("U1",ours,null),null).get("id");
        assertEquals(33L,stock());
        service.cancel(auth,1L,id);
        assertEquals(9L,stock());assertEquals(0L,batch(id).get("remaining"));
        status("purchase_not_available",()->service.cancel(auth,1L,id));
        assertEquals(1,service.purchases(auth,1L).size());
        Long again=(Long)service.receive(auth,1L,bill("U1",ours,null),null).get("id");
        db.update("UPDATE mrp_purchase_batch SET remaining=remaining-1 WHERE receipt_id=?",again);
        status("purchase_already_used",()->service.cancel(auth,1L,again));
    }
    @Test void packsAlreadyCountedGetACostWithoutBeingAddedTwice(){
        var service=purchases();
        db.execute("UPDATE product_inventory SET available_quantity=34");
        service.receive(auth,1L,bill("S1",ours,true),null);
        assertEquals(34L,stock());
        status("not_enough_on_shelf",()->service.receive(auth,1L,bill("S2",ours,true),null));
    }
}
