package com.broandbro.qrapp.config;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="RUN_HIGH_TECH_DEMO_DB_TEST", matches="true")
class PartnerDemoSeedPostgresTest {
    // Deliberately fixed to the disposable local CI database. Never read production credentials.
    private static final String URL="jdbc:postgresql://127.0.0.1:5432/broandbro_local";
    private static final String USER="broandbro_local";
    private static final String PASSWORD="brobro-local-only";

    @Test
    void seedsAndReconcilesIsolatedDataset() throws Exception {
        Flyway.configure().dataSource(URL,USER,PASSWORD).locations("classpath:db/migration").load().migrate();
        Path seed=Path.of("../scripts/demo/urbanwrk-hightech-city.sql");
        assertTrue(Files.isRegularFile(seed));
        try(Connection c=DriverManager.getConnection(URL,USER,PASSWORD); Statement s=c.createStatement()){
            c.setAutoCommit(false);
            try {
                s.execute("""
                    INSERT INTO public.partner(partner_code,legal_name,display_name,status,primary_contact_name,
                    primary_contact_email,primary_contact_phone,gst_registered,created_at,updated_at,version)
                    VALUES ('URBANWRK-E69AB3F33DDF4762B940','Test UrbanWrk','URBAN WRK','ACTIVE','Test',
                    'fixture@example.invalid','0000000000',false,now(),now(),0)
                    """);
                s.execute("""
                    INSERT INTO public.users(phone,password,name,role,active,is_admin,is_super_user,terms_accepted,must_change_password,created_at)
                    VALUES ('0000000001','TEST_ONLY','Test partner','PARTNER_ADMIN',true,false,false,false,false,now())
                    """);
                s.execute("""
                    INSERT INTO public.partner_user(partner_id,user_id,active,created_at,updated_at)
                    SELECT p.id,u.id,true,now(),now() FROM public.partner p CROSS JOIN public.users u
                    WHERE p.partner_code='URBANWRK-E69AB3F33DDF4762B940' AND u.phone='0000000001'
                    """);
                long publicOrders=number(s,"SELECT count(*) FROM public.orders");
                long publicLocations=number(s,"SELECT count(*) FROM public.locations");
                s.execute(Files.readString(seed));
                assertEquals(240,number(s,"SELECT count(*) FROM urbanwrk_demo.users WHERE role='CUSTOMER'"));
                assertEquals(16,number(s,"SELECT count(*) FROM urbanwrk_demo.menu_item"));
                assertTrue(number(s,"SELECT count(*) FROM urbanwrk_demo.orders")>=4000);
                assertEquals(0,number(s,"SELECT count(*) FROM urbanwrk_demo.demo_metadata WHERE enabled"));
                assertEquals(publicOrders,number(s,"SELECT count(*) FROM public.orders"));
                assertEquals(publicLocations,number(s,"SELECT count(*) FROM public.locations"));
                assertEquals(0,number(s,"SELECT count(*) FROM urbanwrk_demo.users WHERE token IS NOT NULL"));
                assertEquals(0,number(s,"SELECT count(*) FROM urbanwrk_demo.orders WHERE razorpay_payment_id IS NOT NULL"));
                assertEquals(0,number(s,"SELECT count(*) FROM urbanwrk_demo.demo_metadata WHERE location_id<>900001"));
                System.out.println("Disposable PostgreSQL fixture verified: orders="+number(s,"SELECT count(*) FROM urbanwrk_demo.orders"));
            } finally {
                c.rollback();
            }
            assertEquals(0,number(s,"SELECT count(*) FROM pg_namespace WHERE nspname='urbanwrk_demo'"));
        }
    }
    private static long number(Statement s,String sql)throws Exception{
        try(var rows=s.executeQuery(sql)){assertTrue(rows.next());return rows.getLong(1);}
    }
}
