package com.broandbro.qrapp.config;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import com.broandbro.qrapp.controller.PartnerDemoAdminController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.core.io.ClassPathResource;
import java.nio.charset.StandardCharsets;
import static org.junit.jupiter.api.Assertions.*;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import com.broandbro.qrapp.entity.Location;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.Map;
import java.util.List;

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
        try(var resource=new ClassPathResource("demo/urbanwrk-hightech-city.sql").getInputStream()){
            assertEquals(Files.readString(seed),new String(resource.readAllBytes(),StandardCharsets.UTF_8));
        }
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
                long partnerId=number(s,"SELECT id FROM public.partner WHERE partner_code='URBANWRK-E69AB3F33DDF4762B940'");
                var controller=new PartnerDemoAdminController(new JdbcTemplate(new SingleConnectionDataSource(c,true)),true);
                assertFalse(controller.status(partnerId).provisioned());
                var generated=controller.execute(partnerId);
                assertTrue(generated.provisioned());
                assertFalse(generated.enabled());
                assertEquals("Hi-Tech City",generated.locationName());
                long generatedOrders=number(s,"SELECT count(*) FROM urbanwrk_demo.orders");
                assertEquals(generated,controller.execute(partnerId));
                assertEquals(generatedOrders,number(s,"SELECT count(*) FROM urbanwrk_demo.orders"));
                assertEquals(240,number(s,"SELECT count(*) FROM urbanwrk_demo.users WHERE role='CUSTOMER'"));
                assertEquals(16,number(s,"SELECT count(*) FROM urbanwrk_demo.menu_item"));
                assertTrue(number(s,"SELECT count(*) FROM urbanwrk_demo.orders")>=4000);
                assertEquals(0,number(s,"SELECT count(*) FROM urbanwrk_demo.demo_metadata WHERE enabled"));
                assertEquals(publicOrders,number(s,"SELECT count(*) FROM public.orders"));
                assertEquals(publicLocations,number(s,"SELECT count(*) FROM public.locations"));
                assertEquals(0,number(s,"SELECT count(*) FROM urbanwrk_demo.users WHERE token IS NOT NULL"));
                assertEquals(0,number(s,"SELECT count(*) FROM urbanwrk_demo.orders WHERE razorpay_payment_id IS NOT NULL"));
                assertEquals(0,number(s,"SELECT count(*) FROM urbanwrk_demo.demo_metadata WHERE location_id<>900001"));
                assertEquals(1,number(s,"SELECT count(*) FROM urbanwrk_demo.locations WHERE name='Hi-Tech City' AND id=900001"));
                assertTrue(controller.toggle(partnerId,new PartnerDemoAdminController.ToggleRequest(true)).enabled());
                assertThrows(ResponseStatusException.class,()->controller.remove(partnerId,"Hi-Tech City"));
                assertFalse(controller.toggle(partnerId,new PartnerDemoAdminController.ToggleRequest(false)).enabled());
                assertEquals(generatedOrders,number(s,"SELECT count(*) FROM urbanwrk_demo.orders"));
                // A transaction-local path never reads live business data while selected.
                s.execute("SET LOCAL search_path TO urbanwrk_demo,pg_catalog");
                assertEquals(generatedOrders,number(s,"SELECT count(*) FROM orders"));
                s.execute("SET LOCAL search_path TO public");
                assertEquals(publicOrders,number(s,"SELECT count(*) FROM orders"));
                // Commit the disposable fixture so its temporary table is dropped.
                assertTrue(controller.toggle(partnerId,new PartnerDemoAdminController.ToggleRequest(true)).enabled());
                c.commit();
                verifyPartnerReadIsolation(generatedOrders,publicOrders);
                assertFalse(controller.toggle(partnerId,new PartnerDemoAdminController.ToggleRequest(false)).enabled());
                c.commit();
                verifyDisabledPartnerRead();
                assertFalse(controller.remove(partnerId,"Hi-Tech City").provisioned());
                assertEquals(0,number(s,"SELECT count(*) FROM pg_namespace WHERE nspname='urbanwrk_demo'"));
                c.commit();
                assertTrue(controller.execute(partnerId).provisioned());
                assertEquals(240,number(s,"SELECT count(*) FROM urbanwrk_demo.users WHERE role='CUSTOMER'"));
                assertEquals(publicOrders,number(s,"SELECT count(*) FROM public.orders"));
                assertEquals(publicLocations,number(s,"SELECT count(*) FROM public.locations"));
                System.out.println("Disposable PostgreSQL fixture verified: orders="+generatedOrders+"; lifecycle and regeneration passed");
            } finally {
                c.rollback();
            }
            assertEquals(0,number(s,"SELECT count(*) FROM pg_namespace WHERE nspname='urbanwrk_demo'"));
        }
    }
    private static void verifyPartnerReadIsolation(long demoOrders,long liveOrders) throws Exception {
        verifyFilter(true,demoOrders,liveOrders);
    }
    private static void verifyDisabledPartnerRead() throws Exception {
        verifyFilter(false,0,0);
    }
    private static void verifyFilter(boolean enabled,long demoOrders,long liveOrders) throws Exception {
        HikariConfig config=new HikariConfig();
        config.setJdbcUrl(URL); config.setUsername(USER); config.setPassword(PASSWORD);
        config.setMaximumPoolSize(1); config.setMinimumIdle(1);
        try(HikariDataSource ds=new HikariDataSource(config)){
            var factory=new LocalContainerEntityManagerFactoryBean();
            factory.setDataSource(ds);
            factory.setManagedTypes(PersistenceManagedTypes.of(Location.class.getName()));
            factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","none","hibernate.cache.use_second_level_cache",false));
            factory.afterPropertiesSet();
            try {
                var emf=factory.getObject();
                var tm=new JpaTransactionManager(emf);
                tm.afterPropertiesSet();
                var em=SharedEntityManagerCreator.createSharedEntityManager(emf);
                var filter=new PartnerDemoConfiguration().partnerDemoFilter(em,tm,true).getFilter();
                SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                    "0000000001",null,List.of(new SimpleGrantedAuthority("ROLE_PARTNER_ADMIN"))));
                var availability=new MockHttpServletResponse();
                filter.doFilter(request("GET","/api/v1/partner/demo/availability",false),availability,(req,res)->fail("Availability must be handled by filter"));
                assertEquals(200,availability.getStatus());
                assertEquals("{\"available\":"+enabled+"}",availability.getContentAsString());
                var response=new MockHttpServletResponse();
                filter.doFilter(request("GET","/api/v1/partner/me",true),response,(req,res)->{
                    assertTrue(enabled,"Disabled demo must not invoke controller");
                    assertEquals("Hi-Tech City",em.find(Location.class,900001L).getName());
                    assertEquals(demoOrders,((Number)em.createNativeQuery("SELECT count(*) FROM orders").getSingleResult()).longValue());
                    assertEquals(demoOrders,new JdbcTemplate(ds).queryForObject("SELECT count(*) FROM orders",Long.class));
                });
                assertEquals(enabled?200:503,response.getStatus());
                if(enabled){
                    assertEquals("synthetic-demo",response.getHeader("X-Partner-Dataset"));
                    new TransactionTemplate(tm).executeWithoutResult(tx->{
                        assertNull(em.find(Location.class,900001L));
                        assertEquals(liveOrders,((Number)em.createNativeQuery("SELECT count(*) FROM orders").getSingleResult()).longValue());
                    });
                    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                        "unassociated-test-user",null,List.of(new SimpleGrantedAuthority("ROLE_PARTNER_ADMIN"))));
                    var denied=new MockHttpServletResponse();
                    filter.doFilter(request("GET","/api/v1/partner/me",true),denied,(req,res)->fail("Unassociated partner must be denied"));
                    assertEquals(403,denied.getStatus());
                }
                var mutation=new MockHttpServletResponse();
                filter.doFilter(request("POST","/api/v1/partner/finance/settlements",true),mutation,(req,res)->fail("Demo mutations must be denied"));
                assertEquals(403,mutation.getStatus());
            } finally {
                SecurityContextHolder.clearContext();
                factory.destroy();
            }
        }
    }
    private static MockHttpServletRequest request(String method,String path,boolean demo){
        var request=new MockHttpServletRequest(method,path);
        request.setServletPath(path);
        if(demo) request.addHeader("X-Partner-Demo","hightech");
        return request;
    }
    private static long number(Statement s,String sql)throws Exception{
        try(var rows=s.executeQuery(sql)){assertTrue(rows.next());return rows.getLong(1);}
    }
}
