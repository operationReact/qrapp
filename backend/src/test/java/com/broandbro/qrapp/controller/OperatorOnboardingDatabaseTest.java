package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.exception.OtpException;
import com.broandbro.qrapp.service.OperatorEmailService;
import com.broandbro.qrapp.service.WhatsAppOtpService;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named="MENU_IMAGE_BATCH_TEST_JDBC_URL",matches=".+")
class OperatorOnboardingDatabaseTest extends OperatingModelDatabaseTest {
    private OperatorOnboardingController controller;
    private UserRepository users;
    private Authentication admin;
    @BeforeEach void onboarding() throws Exception {
        try(var in=new ClassPathResource("db/migration/V180__operator_invitation_onboarding.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V182__operator_payout_bank_details.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8).split("ALTER TABLE operator_payout")[0]);
        }
        try(var in=new ClassPathResource("db/migration/V188__operator_agreement_management.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V218__operator_online_agreement.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V231__operator_removed.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V232__operator_invitation_pictures.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V233__operator_agreement_suggestions.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        db.execute("CREATE TABLE location_admin_staff(user_id BIGINT PRIMARY KEY REFERENCES users(id),location_id BIGINT NOT NULL,operator_id BIGINT REFERENCES food_court_operator(id))");
        db.execute("ALTER TABLE users ADD COLUMN default_location_id BIGINT, ADD COLUMN role TEXT, ADD COLUMN active BOOLEAN DEFAULT true, ADD COLUMN token TEXT, ADD COLUMN is_admin BOOLEAN DEFAULT false, ADD COLUMN is_super_user BOOLEAN DEFAULT false, ADD COLUMN phone TEXT, ADD COLUMN name TEXT, ADD COLUMN must_change_password BOOLEAN DEFAULT false");
        db.execute("CREATE TABLE IF NOT EXISTS app_settings(key VARCHAR(128) PRIMARY KEY, value VARCHAR(1024) NOT NULL, description VARCHAR(512), updated_at TIMESTAMPTZ DEFAULT now())");
        db.execute("CREATE TABLE user_location_access(user_id BIGINT NOT NULL REFERENCES users(id),location_id BIGINT NOT NULL REFERENCES locations(id),role TEXT NOT NULL,active BOOLEAN NOT NULL,UNIQUE(user_id,location_id))");
        db.queryForObject("SELECT setval(pg_get_serial_sequence('food_court_operator','id'),2)",Long.class);
        users=mock(UserRepository.class);PasswordEncoder encoder=mock(PasswordEncoder.class);admin=mock(Authentication.class);
        when(admin.getName()).thenReturn("super-admin-test");
        when(users.findByPhone(anyString())).thenReturn(Optional.empty());
        when(encoder.encode(anyString())).thenReturn("fixture-encoded");
        when(users.saveAndFlush(any(User.class))).thenAnswer(invocation->{
            User user=invocation.getArgument(0);
            assertEquals(UserRole.ADMIN,user.getRole());
            assertTrue(user.getIsAdmin());assertFalse(user.getIsSuperUser());assertEquals("fixture-encoded",user.getPassword());
            user.setId(100L);db.update("INSERT INTO users(id,role,is_admin,is_super_user,phone) VALUES (?,'ADMIN',true,false,?)",user.getId(),user.getPhone());return user;
        });
        controller=new OperatorOnboardingController(db,users,encoder);
        company=mock(CompanySignature.class);email=mock(OperatorEmailService.class);codes=mock(WhatsAppOtpService.class);
        doThrow(new OtpException("invalid_otp")).when(codes).verifyPartnerSigningOtp(anyString(),eq("000000"));
        online=new OperatorOnlineAgreementController(db,email,codes,company);
        when(company.current()).thenReturn(new CompanySignature.Signer("Fixture Director","Director",null));
        online.approveTerms(new OperatorOnlineAgreementController.Terms(TERMS,true,"Fixture Director","Director",picture(),false),admin);
    }
    private static final String TERMS="1. Menu\nBro & Bro decides the menu.\n\n2. What you receive\nMaking cost Rs 20, expected profit 100%, credited Rs 40.";
    private CompanySignature company;
    private OperatorEmailService email;
    private WhatsAppOtpService codes;
    private OperatorOnlineAgreementController online;
    private static String picture(){
        try{
            var image=new java.awt.image.BufferedImage(300,100,java.awt.image.BufferedImage.TYPE_INT_ARGB);
            var canvas=image.createGraphics();canvas.setColor(java.awt.Color.BLACK);canvas.fillRect(20,40,200,4);canvas.dispose();
            var out=new java.io.ByteArrayOutputStream();javax.imageio.ImageIO.write(image,"png",out);
            return "data:image/png;base64,"+java.util.Base64.getEncoder().encodeToString(out.toByteArray());
        }catch(java.io.IOException e){throw new IllegalStateException(e);}
    }
    /** An invitation from before agreements were signed online. */
    private java.util.Map<String,Object> paperInvite(){
        var invite=controller.invite(request(),admin);
        db.update("UPDATE operator_onboarding SET terms_id=NULL,offered_at=NULL,agreement_required=true,platform_commission=NULL,space_commission=NULL,settlement_cycle=NULL WHERE id=?",invite.get("id"));
        return invite;
    }
    private static String reason(org.junit.jupiter.api.function.Executable action){return assertThrows(ResponseStatusException.class,action).getReason();}
    private OperatorOnboardingController.Invitation request(){
        return new OperatorOnboardingController.Invitation(1L,"Fixture Services","Fixture Contact","test@example.invalid","9876543210",7,java.util.List.of("Accounts@example.invalid"),true,"DAILY");
    }
    private OperatorOnboardingController.Application form(String token){
        return new OperatorOnboardingController.Application(token,"Fixture Services","Fixture","LLP","Fixture address",null,"12345678901234",true,"Fixture Services","Fixture Bank","000000123456","000000123456","TEST0123456");
    }
    private OperatorOnboardingController.Approval approval(){
        return new OperatorOnboardingController.Approval(new BigDecimal("5.00"),new BigDecimal("8.00"),"WEEKLY","AGREEMENT-TEST",true);
    }
    @Test void invitationReviewActivationAndLocationAssignment(){
        var invite=paperInvite();long id=((Number)invite.get("id")).longValue();String token=(String)invite.get("token");
        assertNotEquals(token,db.queryForObject("SELECT invite_hash FROM operator_onboarding WHERE id=?",String.class,id));
        assertEquals("One",controller.application(new OperatorOnboardingController.Token(token)).get("locationName"));
        assertThrows(ResponseStatusException.class,()->controller.invite(request(),admin));
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        assertThrows(ResponseStatusException.class,()->controller.activation(new OperatorOnboardingController.Token(token)));
        controller.submit(form(token));assertThrows(ResponseStatusException.class,()->controller.submit(form(token)));
        verify(users,never()).saveAndFlush(any(User.class));
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        assertEquals("3456",controller.list().get(0).get("bankLast4"));
        assertFalse(controller.list().get(0).containsKey("accountNumber"));
        assertEquals("000000123456",controller.bank(id,admin).getBody().get("accountNumber"));
        controller.verifyBank(id,new OperatorOnboardingController.BankVerification("verified-fixture"),admin);
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        var agreements=new OperatorAgreementController(db,org.mockito.Mockito.mock(CompanySignature.class));
        long templateId=((Number)agreements.template(new OperatorAgreementController.Template("Fixture operating agreement","1","Fixture clauses","Fixture terms"),admin).get("id")).longValue();
        var today=com.broandbro.qrapp.time.BusinessTime.today();
        var issue=new OperatorAgreementController.Issue(id,templateId,"Fixture company","Fixture address","Company representative","Operator representative","Fixture jurisdiction","OPERATING_SERVICES",today,today.plusYears(1),new BigDecimal("5.00"),new BigDecimal("8.00"),"WEEKLY");
        assertThrows(ResponseStatusException.class,()->agreements.issue(issue,admin));
        agreements.review(templateId,new OperatorAgreementController.Review("fixture review",true),admin);
        long agreementId=((Number)agreements.issue(issue,admin).get("id")).longValue();
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        byte[] issued=agreements.download(agreementId,false,admin).getBody();
        assertThrows(ResponseStatusException.class,()->agreements.execution(agreementId,new org.springframework.mock.web.MockMultipartFile("document","issued.pdf","application/pdf",issued),"EXTERNAL_WET_INK","fixture authority","fixture stamp","fixture registration","fixture execution",true,admin));
        var signing=new OperatorAgreementSigningController(db);
        String firstSigning=(String)agreements.signingLink(agreementId,admin).get("token");
        db.update("UPDATE operator_agreement_signing_request SET expires_at=now()-interval '1 hour' WHERE agreement_id=?",agreementId);
        assertThrows(ResponseStatusException.class,()->signing.review(new OperatorAgreementSigningController.Token(firstSigning)));
        String signingToken=(String)agreements.signingLink(agreementId,admin).get("token");
        assertThrows(ResponseStatusException.class,()->signing.review(new OperatorAgreementSigningController.Token(firstSigning)));
        assertEquals("Operator representative",signing.review(new OperatorAgreementSigningController.Token(signingToken)).getBody().get("operator_signer"));
        assertArrayEquals(issued,signing.pdf(new OperatorAgreementSigningController.Token(signingToken)).getBody());
        byte[] signedFixture=OperatorAgreementController.pdf("Synthetic test execution evidence only");
        String issuedHash=OperatorAgreementController.hash(issued);
        var upload=new org.springframework.mock.web.MockMultipartFile("document","fixture.pdf","application/pdf",signedFixture);
        assertThrows(ResponseStatusException.class,()->signing.returned(signingToken,"wrong","Operator representative",true,upload));
        assertThrows(ResponseStatusException.class,()->signing.returned(signingToken,issuedHash,"Wrong representative",true,upload));
        try{assertEquals("RETURNED_FOR_VERIFICATION",signing.returned(signingToken,issuedHash,"Operator representative",true,upload).getBody().get("status"));}catch(java.io.IOException e){throw new AssertionError(e);}
        assertThrows(ResponseStatusException.class,()->signing.review(new OperatorAgreementSigningController.Token(signingToken)));
        assertThrows(ResponseStatusException.class,()->agreements.signingLink(agreementId,admin));
        assertArrayEquals(signedFixture,agreements.returnedPdf(agreementId,admin).getBody());
        try{agreements.execution(agreementId,new org.springframework.mock.web.MockMultipartFile("document","fixture.pdf","application/pdf",signedFixture),"EXTERNAL_WET_INK","fixture authority","fixture stamp","fixture registration","fixture execution",true,admin);}catch(java.io.IOException e){throw new AssertionError(e);}
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        var correctApproval=new OperatorOnboardingController.Approval(new BigDecimal("5.00"),new BigDecimal("8.00"),"WEEKLY",OperatorAgreementController.reference(agreementId),true);
        var result=controller.approve(id,correctApproval,admin);String activation=(String)result.get("token");
        assertNotEquals(token,activation);
        assertEquals(0,db.queryForObject("SELECT count(*) FROM location_operating_model_revision",Integer.class));
        assertThrows(ResponseStatusException.class,()->controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",false)));
        assertEquals("Fixture Services",controller.activation(new OperatorOnboardingController.Token(activation)).get("legalName"));
        assertThrows(ResponseStatusException.class,()->controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",true)));
        assertArrayEquals(signedFixture,controller.activationAgreement(new OperatorOnboardingController.Token(activation)).getBody());
        String hash=OperatorAgreementController.hash(signedFixture);
        assertEquals(hash,controller.activation(new OperatorOnboardingController.Token(activation)).get("agreementHash"));
        assertEquals("ACTIVE",controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",true,hash)).get("status"));
        assertEquals(hash,db.queryForObject("SELECT accepted_hash FROM operator_agreement WHERE id=?",String.class,agreementId));
        Authentication operatorAuth=mock(Authentication.class);when(operatorAuth.getName()).thenReturn("+919876543210");
        assertEquals(1,agreements.mine(operatorAuth,1L).size());
        assertTrue(agreements.mine(operatorAuth,2L).isEmpty());
        assertThrows(ResponseStatusException.class,()->agreements.downloadMine(agreementId,2L,operatorAuth));
        assertArrayEquals(signedFixture,agreements.downloadMine(agreementId,1L,operatorAuth).getBody());
        assertEquals("OPERATOR_MANAGED",db.queryForObject("SELECT operating_model FROM location_operating_model_revision WHERE location_id=1",String.class));
        assertEquals(1L,db.queryForObject("SELECT default_location_id FROM users WHERE id=100",Long.class));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM user_location_access WHERE user_id=100 AND location_id=1 AND role='ADMIN' AND active",Integer.class));
        assertEquals(0,db.queryForObject("SELECT count(*) FROM user_location_access WHERE user_id=100 AND location_id<>1",Integer.class));
        assertEquals(100L,db.queryForObject("SELECT user_id FROM food_court_operator_user WHERE user_id=100",Long.class));
        assertThrows(ResponseStatusException.class,()->controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",true)));
        assertEquals(6,db.queryForObject("SELECT count(*) FROM operator_onboarding_audit WHERE onboarding_id=?",Integer.class,id));
        // Membership controls also revoke the normal admin account and its grant.
        var operating=new OperatingModelController(db,users,mock(PasswordEncoder.class));
        Long operatorId=db.queryForObject("SELECT operator_id FROM operator_onboarding WHERE id=?",Long.class,id);
        db.update("UPDATE users SET token='old-session' WHERE id=100");
        operating.accountStatus(operatorId,100L,false);
        assertFalse(db.queryForObject("SELECT active FROM users WHERE id=100",Boolean.class));
        assertNull(db.queryForObject("SELECT token FROM users WHERE id=100",String.class));
        assertFalse(db.queryForObject("SELECT active FROM user_location_access WHERE user_id=100",Boolean.class));
        operating.accountStatus(operatorId,100L,true);
        assertTrue(db.queryForObject("SELECT active FROM users WHERE id=100",Boolean.class));
        assertTrue(db.queryForObject("SELECT active FROM user_location_access WHERE user_id=100",Boolean.class));
        Long revision=db.queryForObject("SELECT max(id) FROM location_operating_model_revision WHERE location_id=1",Long.class);
        operating.configure(1L,new OperatingModelController.ModelRequest("SELF_OPERATED",null,BigDecimal.ZERO,BigDecimal.ZERO,null,revision),admin);
        assertFalse(db.queryForObject("SELECT active FROM users WHERE id=100",Boolean.class));
        assertFalse(db.queryForObject("SELECT active FROM user_location_access WHERE user_id=100",Boolean.class));
        // Without a food court the login waits, and opens again with the next one.
        operating.accountStatus(operatorId,100L,true);
        assertFalse(db.queryForObject("SELECT active FROM users WHERE id=100",Boolean.class));
        assertEquals(true,operating.accounts(operatorId).get(0).get("switchedOn"));assertEquals(false,operating.accounts(operatorId).get(0).get("active"));
        operating.configure(2L,new OperatingModelController.ModelRequest("OPERATOR_MANAGED",operatorId,new BigDecimal("7"),new BigDecimal("10"),"DAILY",null),admin);
        assertTrue(db.queryForObject("SELECT active FROM users WHERE id=100",Boolean.class));
        assertEquals(java.util.List.of(2L),open(100));assertEquals(2L,db.queryForObject("SELECT default_location_id FROM users WHERE id=100",Long.class));
    }
    private java.util.List<Long> open(long user){return db.queryForList("SELECT location_id FROM user_location_access WHERE user_id=? AND active ORDER BY location_id",Long.class,user);}
    private static OperatingModelController.ModelRequest run(Long operator,Long revision){
        return new OperatingModelController.ModelRequest(operator==null?"SELF_OPERATED":"OPERATOR_MANAGED",operator,null,null,operator==null?null:"DAILY",revision);
    }
    private Long revision(long location){return db.queryForObject("SELECT max(id) FROM location_operating_model_revision WHERE location_id=?",Long.class,location);}
    private static OperatingModelController.Removal next(Long... pairs){
        var next=new java.util.ArrayList<OperatingModelController.Next>();
        for(int i=0;i<pairs.length;i+=2)next.add(new OperatingModelController.Next(pairs[i],pairs[i+1]));
        return new OperatingModelController.Removal(next);
    }
    private java.util.Map<String,Object> operator(OperatingModelController operating,long id){return operating.operators().stream().filter(o->o.get("id").equals(id)).findFirst().orElse(null);}

    @Test void loginsFollowTheFoodCourtsAnOperatorRuns(){
        var operating=new OperatingModelController(db,users,mock(PasswordEncoder.class));
        db.update("INSERT INTO users(id,role,phone,token) VALUES (201,'ADMIN','201','a'),(202,'ADMIN','202','b'),(203,'KITCHEN_STAFF','203','c'),(204,'ADMIN','204','d')");
        db.update("INSERT INTO food_court_operator_user(user_id,operator_id,created_by,active) VALUES (201,1,'test',true),(202,2,'test',true),(204,1,'test',false)");
        var invite=controller.invite(request(),admin);
        operating.configure(1L,run(1L,null),admin);operating.configure(2L,run(1L,null),admin);
        assertEquals("REVOKED",db.queryForObject("SELECT status FROM operator_onboarding WHERE id=?",String.class,invite.get("id")));
        assertEquals(java.util.List.of(1L,2L),open(201));assertTrue(open(202).isEmpty());assertTrue(open(204).isEmpty());
        db.update("INSERT INTO location_admin_staff VALUES (203,1,1)");db.update("INSERT INTO user_location_access VALUES (203,1,'KITCHEN_STAFF',true)");

        // One of two goes to someone else: the first keeps the other, and their team there is out.
        operating.configure(1L,run(2L,revision(1)),admin);
        assertEquals(java.util.List.of(2L),open(201));assertEquals(java.util.List.of(1L),open(202));assertTrue(open(203).isEmpty());
        assertEquals("a",db.queryForObject("SELECT token FROM users WHERE id=201",String.class));assertNull(db.queryForObject("SELECT token FROM users WHERE id=203",String.class));
        operating.accountStatus(1L,204L,true);assertEquals(java.util.List.of(2L),open(204));
        operating.configure(2L,run(null,revision(2)),admin);
        assertFalse(db.queryForObject("SELECT active FROM users WHERE id=201",Boolean.class));
    }
    @Test void anOperatorWithoutRecordsIsDeletedAndOneWithOrdersIsKept(){
        var operating=new OperatingModelController(db,users,mock(PasswordEncoder.class));
        db.update("INSERT INTO users(id,role,phone) VALUES (201,'ADMIN','+919876543210')");
        db.update("INSERT INTO food_court_operator_user(user_id,operator_id,created_by) VALUES (201,1,'test')");
        db.update("INSERT INTO operator_onboarding(id,location_id,invited_business,contact_name,email,phone,status,invite_expires_at,operator_id,user_id,created_by) VALUES (900,1,'A','A','a@example.invalid','0','ACTIVE',now(),1,201,'test')");
        db.update("INSERT INTO operator_onboarding_bank(onboarding_id,account_holder,bank_name,account_number,ifsc) VALUES (900,'A','Bank','000000123456','TEST0123456')");
        db.update("INSERT INTO operator_onboarding_audit(onboarding_id,event,actor) VALUES (900,'INVITED','test')");
        operating.configure(1L,run(1L,null),admin);
        assertEquals("Renamed",operator(operating,(Long)operating.editOperator(1L,new OperatingModelController.OperatorRequest("Renamed","New person","99")).get("id")).get("legalName"));
        assertEquals("operator_name_exists",reason(()->operating.editOperator(1L,new OperatingModelController.OperatorRequest("operator b",null,null))));
        assertEquals(false,operator(operating,1).get("hasRecords"));
        assertEquals("configuration_changed_refresh",reason(()->operating.removeOperator(1L,next(),admin)));
        assertEquals(true,operating.removeOperator(1L,next(1L,2L),admin).get("deleted"));
        assertNull(operator(operating,1));assertEquals(0,db.queryForObject("SELECT count(*) FROM operator_onboarding WHERE id=900",Integer.class));
        assertEquals("deleted-user-201",db.queryForObject("SELECT phone FROM users WHERE id=201",String.class));
        assertEquals(2L,db.queryForObject("SELECT operator_id FROM location_operating_model_revision WHERE id=?",Long.class,revision(1)));

        order(1,"COMPLETED","PAID",false);
        assertEquals(true,operator(operating,2).get("hasRecords"));
        assertEquals(false,operating.removeOperator(2L,next(1L,null),admin).get("deleted"));
        assertNotNull(operator(operating,2).get("removedAt"));
        assertEquals(2L,db.queryForObject("SELECT operator_id FROM operating_order_commission_review WHERE order_id=1",Long.class));
        assertEquals("operator_not_found",reason(()->operating.configure(1L,run(2L,revision(1)),admin)));
        operating.restoreOperator(2L);assertNull(operator(operating,2).get("removedAt"));
        operating.configure(1L,run(2L,revision(1)),admin);
    }
    @Test void migrationUpgradesOnlyCurrentActiveOnboardedOperator() throws Exception {
        // Simulate an already activated account from the previous release.
        db.update("INSERT INTO users(id,role,token) VALUES (101,'OPERATOR_ADMIN','old-token'),(102,'OPERATOR_ADMIN','legacy-token')");
        agreement(1,8,5);
        db.update("INSERT INTO food_court_operator_user(user_id,operator_id,created_by) VALUES (101,1,'test'),(102,2,'test')");
        db.update("""
            INSERT INTO operator_onboarding(location_id,invited_business,contact_name,email,phone,status,
                invite_expires_at,operator_id,user_id,created_by)
            VALUES (1,'Fixture','Contact','test@example.invalid','9876543210','ACTIVE',now(),1,101,'test'),
                   (2,'Other','Contact','other@example.invalid','9876543211','ACTIVE',now(),2,102,'test')
            """);
        try(var in=new ClassPathResource("db/migration/V181__onboarded_operator_location_admin.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        assertEquals("ADMIN",db.queryForObject("SELECT role FROM users WHERE id=101",String.class));
        assertNull(db.queryForObject("SELECT token FROM users WHERE id=101",String.class));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM user_location_access WHERE user_id=101 AND location_id=1 AND active",Integer.class));
        assertEquals("OPERATOR_ADMIN",db.queryForObject("SELECT role FROM users WHERE id=102",String.class));
        assertEquals(0,db.queryForObject("SELECT count(*) FROM user_location_access WHERE user_id=102",Integer.class));
    }
    @Test void expiredRevokedAndReissuedLinksCannotBeUsed(){
        var invite=paperInvite();long id=((Number)invite.get("id")).longValue();String first=(String)invite.get("token");
        db.update("UPDATE operator_onboarding SET invite_expires_at=now()-interval '1 hour' WHERE id=?",id);
        assertThrows(ResponseStatusException.class,()->controller.submit(form(first)));
        String second=(String)controller.reissue(id,null,admin).get("token");
        controller.submit(form(second));
        String correction=(String)controller.changes(id,new OperatorOnboardingController.Review("Correct registration"),admin).get("token");
        assertEquals("Correct registration",controller.application(new OperatorOnboardingController.Token(correction)).get("review_note"));
        controller.revoke(id,admin);
        assertThrows(ResponseStatusException.class,()->controller.submit(form(correction)));
        verify(users,never()).saveAndFlush(any(User.class));
    }
    @Test void staleLocationCannotBeApproved(){
        var invite=paperInvite();long id=((Number)invite.get("id")).longValue();
        controller.submit(form((String)invite.get("token")));controller.verifyBank(id,new OperatorOnboardingController.BankVerification("verified-fixture"),admin);agreement(1,8,5);
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        verify(users,never()).saveAndFlush(any(User.class));
    }
    private OperatorOnlineAgreementController.Signing signing(String token,String hash,String code,String account){
        return new OperatorOnlineAgreementController.Signing(token,hash,true,"Fixture Contact","Owner",picture(),code,"Fixture Services","Fixture","LLP","Fixture address",null,"12345678901234",
            "Fixture Services","Fixture Bank",account,account,"TEST0123456");
    }
    private OperatorOnlineAgreementController.Token open(String token){return new OperatorOnlineAgreementController.Token(token);}
    private static String text(byte[] pdf) throws Exception {
        try(var document=org.apache.pdfbox.Loader.loadPDF(pdf)){return new org.apache.pdfbox.text.PDFTextStripper().getText(document).replaceAll("\\s+"," ");}
    }
    private OperatorSuggestionController suggesting(){return new OperatorSuggestionController(db,email,online);}
    private static OperatorSuggestionController.Suggestion want(Integer part,String want){return new OperatorSuggestionController.Suggestion(part,want,"Why not");}
    @SuppressWarnings("unchecked") private static java.util.List<java.util.Map<String,Object>> suggestions(java.util.Map<String,Object> page){return (java.util.List<java.util.Map<String,Object>>)page.get("suggestions");}
    @Test void anOperatorSuggestsChangesAndSignsWhatWasAgreed() throws Exception {
        var http=new org.springframework.mock.web.MockHttpServletRequest();var suggest=suggesting();
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();String token=(String)invite.get("token"),hash=(String)online.open(open(token)).getBody().get("offerHash");
        java.util.function.BiFunction<String,java.util.List<OperatorSuggestionController.Suggestion>,java.util.Map<String,Object>> send=(at,items)->suggest.suggest(new OperatorSuggestionController.Suggestions(token,at,items)).getBody();
        assertEquals("terms_changed_reload",reason(()->send.apply("other",java.util.List.of(want(0,"x")))));
        assertEquals("suggestions_required",reason(()->send.apply(hash,java.util.List.of())));
        assertEquals("invalid_suggestion",reason(()->send.apply(hash,java.util.List.of(want(2,"x")))));
        var waiting=send.apply(hash,java.util.List.of(want(0,"Let us propose dishes"),want(1,"Pay more"),want(null,"Close on Sundays")));
        assertEquals(true,waiting.get("waiting"));assertEquals("1. Menu",suggestions(waiting).get(0).get("heading"));
        verify(email).sendSuggestions(argThat(mail->mail.partner().equals("Fixture Services")&&mail.changes().size()==3&&mail.changes().get(0).now().equals("Bro & Bro decides the menu.")&&mail.changes().get(2).part()==null&&mail.about().startsWith("the agreement for ")&&mail.link().endsWith("/admin/operators?who=i"+id)));
        // Nobody signs, and nothing else goes out, before we answer.
        assertEquals("suggestions_waiting",reason(()->online.code(open(token))));
        assertEquals("suggestions_waiting",reason(()->online.sign(signing(token,hash,"123456","000000123456"),http)));
        assertEquals("answer_suggestions_first",reason(()->controller.reissue(id,request(),admin)));
        assertNotNull(controller.list().get(0).get("suggestionsAt"));

        var ids=suggest.list(id).stream().map(item->((Number)item.get("id")).longValue()).toList();
        var yes=new OperatorSuggestionController.Answer(ids.get(0),true,null,"Bro & Bro decides the menu. The operator may propose dishes.",null);
        var no=new OperatorSuggestionController.Answer(ids.get(1),false,null,null,"The payout is the same for everyone.");
        var add=new OperatorSuggestionController.Answer(ids.get(2),true,"Sundays.","The food court is closed on Sundays.",null);
        assertEquals("answer_every_suggestion",reason(()->suggest.answer(id,new OperatorSuggestionController.Answers(java.util.List.of(yes,no),true),admin)));
        String again=(String)suggest.answer(id,new OperatorSuggestionController.Answers(java.util.List.of(yes,no,add),true),admin).get("token");
        assertEquals("nothing_to_answer",reason(()->suggest.answer(id,new OperatorSuggestionController.Answers(java.util.List.of(),true),admin)));
        assertEquals("invitation_invalid_or_expired",reason(()->online.open(open(token))));
        var page=online.open(open(again)).getBody();
        assertEquals("1. Menu\nBro & Bro decides the menu. The operator may propose dishes.\n\n2. What you receive\nMaking cost Rs 20, expected profit 100%, credited Rs 40.\n\n3. Sundays\nThe food court is closed on Sundays.",page.get("terms"));
        assertEquals(java.util.List.of("AGREED","KEPT","AGREED"),suggestions(page).stream().map(item->item.get("status")).toList());assertNotEquals(hash,page.get("offerHash"));
        assertEquals(TERMS,online.terms().get("body")); // Everyone else's agreement stays the same.

        // Our answer goes out as an answer, and sending the link again keeps what was agreed.
        when(email.enabled()).thenReturn(true);when(email.provider()).thenReturn("resend");
        new OperatorEmailController(db,email).send(id,new OperatorEmailController.SendRequest(again,true),admin);
        verify(email).sendAnswer(argThat(mail->mail.agreed()==2&&mail.kept()==1&&mail.link().endsWith(again)&&mail.look().pictures().endsWith("/email/operator-")));
        online.approveTerms(new OperatorOnlineAgreementController.Terms("1. Other\nNewer wording.",true,"Fixture Director","Director",picture(),false),admin);
        String last=(String)controller.reissue(id,request(),admin).get("token");var kept=online.open(open(last)).getBody();
        assertEquals(page.get("terms"),kept.get("terms"));
        online.sign(signing(last,(String)kept.get("offerHash"),"123456","000000123456"),http);
        String signed=text(online.signed(id).getBody());assertTrue(signed.contains("closed on Sundays")&&signed.contains("changes the operator asked for"),signed);
    }
    @Test void suggestionsCanBeTakenBackAndKeepingOursChangesNothing(){
        var suggest=suggesting();var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();String token=(String)invite.get("token"),hash=(String)online.open(open(token)).getBody().get("offerHash");
        suggest.suggest(new OperatorSuggestionController.Suggestions(token,hash,java.util.List.of(want(0,"x"))));
        var back=suggest.withdraw(open(token)).getBody();assertEquals(false,back.get("waiting"));assertTrue(suggestions(back).isEmpty());
        assertEquals("suggestions_answered",reason(()->suggest.withdraw(open(token))));
        suggest.suggest(new OperatorSuggestionController.Suggestions(token,hash,java.util.List.of(want(0,"y"))));
        long asked=((Number)suggest.list(id).get(0).get("id")).longValue();
        assertEquals("numbered_line_in_wording",reason(()->suggest.answer(id,new OperatorSuggestionController.Answers(java.util.List.of(new OperatorSuggestionController.Answer(asked,true,null,"First\n2. Second",null)),true),admin)));
        db.update("UPDATE operator_suggestion SET status='SENT',new_text=NULL WHERE id=?",asked); // Undone by the transaction outside this test.
        String again=(String)suggest.answer(id,new OperatorSuggestionController.Answers(java.util.List.of(new OperatorSuggestionController.Answer(asked,false,null,null,"We need this.")),false),admin).get("token");
        var page=online.open(open(again)).getBody();assertEquals(hash,page.get("offerHash"));assertEquals("We need this.",suggestions(page).get(0).get("reply"));
    }
    @Test void businessDetailsAreCheckedTogetherAndKeptForTheNextVisit(){
        var invite=controller.invite(request(),admin);String token=(String)invite.get("token");
        java.util.function.BiFunction<String,String,org.springframework.http.ResponseEntity<java.util.Map<String,Object>>> send=(pin,gstin)->
            online.details(new OperatorOnlineAgreementController.Details(token," Fixture   Services ","","LLP","Plot 14, Fixture Road","Hyderabad","Telangana",pin,gstin,"12345678901234"));
        var refused=send.apply("012345","J77727288W8282");
        assertEquals(400,refused.getStatusCode().value());assertEquals(java.util.Map.of("pincode","invalid","gstin","invalid"),refused.getBody().get("fields"));
        assertNull(db.queryForObject("SELECT legal_name FROM operator_onboarding WHERE id=?",String.class,invite.get("id")));
        assertEquals("Plot 14, Fixture Road, Hyderabad, Telangana 500081",send.apply("500081","36abcde1234f1z5").getBody().get("businessAddress"));
        var again=(java.util.Map<?,?>)online.open(open(token)).getBody().get("details");
        assertEquals("Fixture Services",again.get("legalName"));assertEquals("36ABCDE1234F1Z5",again.get("gstin"));assertEquals("500081",again.get("pincode"));assertEquals("Plot 14, Fixture Road",again.get("addressLine"));
        assertEquals("INVITED",db.queryForObject("SELECT status FROM operator_onboarding WHERE id=?",String.class,invite.get("id")));
        assertEquals("invitation_invalid_or_expired",reason(()->online.details(new OperatorOnlineAgreementController.Details("A".repeat(43),"A",null,"LLP","B","C","D","500081",null,null))));
    }
    @Test void picturesAreKeptForOneInvitationAndPublicOnlyByTheirToken() throws Exception {
        long id=((Number)controller.invite(request(),admin).get("id")).longValue();var art=new OperatorArtController(db);
        assertNull(OperatorArtController.latest(db,id));assertEquals("",art.made(id).get("madeFrom"));
        java.util.function.Function<String,org.springframework.web.multipart.MultipartFile> file=name->new org.springframework.mock.web.MockMultipartFile(name,"GIF89a-fixture-picture".getBytes(StandardCharsets.US_ASCII));
        art.save(id,"v1|Fixture",file.apply("invite"),file.apply("soon"),file.apply("open"));
        String at=OperatorArtController.latest(db,id),token=at.substring(OperatorArtController.PUBLIC.length(),at.length()-1);
        assertEquals("v1|Fixture",art.made(id).get("madeFrom"));assertEquals(200,art.picture(token,"open").getStatusCode().value());
        assertEquals(404,art.picture(token,"opened").getStatusCode().value());assertEquals(404,art.picture("other","invite").getStatusCode().value());
        assertEquals("invalid_picture",reason(()->art.save(id,"v1",new org.springframework.mock.web.MockMultipartFile("invite","<svg/>".getBytes()),file.apply("soon"),file.apply("open"))));
    }
    @Test void operatorSignsOnlineAndIsNeverToldOfAPercentage() throws Exception {
        var http=new org.springframework.mock.web.MockHttpServletRequest();
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();String token=(String)invite.get("token");
        assertEquals(java.util.List.of("accounts@example.invalid"),online.terms().get("cc"));
        var page=online.open(open(token)).getBody();String hash=(String)page.get("offerHash");
        assertEquals(TERMS,page.get("terms"));assertEquals("DAILY",page.get("settlementCycle"));
        // Our own fees are never told to the operator, on the page or in the document.
        assertFalse(page.toString().toLowerCase().contains("commission"));
        String review=text(online.document(open(token)).getBody());
        assertTrue(review.contains("For each business day")&&review.contains("credited Rs 40")&&review.contains("Awaiting signature"),review);
        assertFalse(review.contains("7%")||review.contains("10%")&&!review.contains("100%"),review);
        assertEquals("sign_agreement_to_submit",reason(()->controller.submit(form(token))));
        assertEquals("terms_changed_reload",reason(()->online.sign(signing(token,"other","123456","000000123456"),http)));
        assertEquals("invalid_or_mismatched_account_number",reason(()->online.sign(signing(token,hash,"123456","12"),http)));
        verify(codes,never()).verifyPartnerSigningOtp(anyString(),anyString());
        assertThrows(OtpException.class,()->online.sign(signing(token,hash,"000000","000000123456"),http));
        assertEquals("INVITED",db.queryForObject("SELECT status FROM operator_onboarding WHERE id=?",String.class,id));
        assertEquals(0,db.queryForObject("SELECT count(*) FROM operator_onboarding_bank",Integer.class));

        online.sign(signing(token,hash,"123456","000000123456"),http);
        verify(email).sendOperatorSigned(argThat(mail->mail.cc().equals(java.util.List.of("accounts@example.invalid"))&&mail.pdf().length>0));
        assertEquals(true,online.open(open(token)).getBody().get("signed"));
        assertEquals("already_accepted",reason(()->online.sign(signing(token,hash,"123456","000000123456"),http)));
        String signed=text(online.signed(id).getBody());
        assertTrue(signed.contains("Signed by both parties")&&signed.contains("ending 3456")&&signed.contains("Fixture Director")&&signed.contains("For the operator"),signed);
        assertFalse(signed.contains("000000123456"));

        // A correction keeps the bank account and needs a new signature.
        String again=(String)controller.changes(id,new OperatorOnboardingController.Review("Correct the address"),admin).get("token");
        var corrected=online.open(open(again)).getBody();
        assertEquals("3456",corrected.get("bankEnding"));assertEquals("Correct the address",corrected.get("reviewNote"));
        assertEquals("application_not_submitted",reason(()->controller.approve(id,approval(),admin)));
        online.sign(signing(again,(String)corrected.get("offerHash"),"123456",null),http);
        assertEquals(2,db.queryForObject("SELECT count(*) FROM operator_signed_agreement WHERE onboarding_id=?",Integer.class,id));

        assertEquals("verify_payout_bank_account_first",reason(()->controller.approve(id,approval(),admin)));
        controller.verifyBank(id,new OperatorOnboardingController.BankVerification("verified-fixture"),admin);
        String activation=(String)controller.approve(id,new OperatorOnboardingController.Approval(null,null,null,null,true),admin).get("token");
        var welcome=controller.activation(new OperatorOnboardingController.Token(activation));
        assertEquals(true,welcome.get("signedOnline"));assertFalse(welcome.containsKey("platformCommission"));
        db.update("INSERT INTO app_settings(key,value) VALUES ('pricing_platform_fee_percent','8')"); // Changed after they were invited.
        assertEquals("ACTIVE",controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",true)).get("status"));
        var model=db.queryForMap("SELECT platform_commission,space_commission,settlement_cycle FROM location_operating_model_revision WHERE location_id=1");
        assertEquals(0,new BigDecimal("8").compareTo((BigDecimal)model.get("platform_commission")));
        assertEquals(0,new BigDecimal("10").compareTo((BigDecimal)model.get("space_commission")));
        assertEquals("DAILY",model.get("settlement_cycle"));
        Authentication operator=mock(Authentication.class);when(operator.getName()).thenReturn("+919876543210");
        var mine=online.mine(1L,operator);assertEquals(1,mine.size());assertTrue(online.mine(2L,operator).isEmpty());
        long copy=((Number)mine.get(0).get("id")).longValue();
        assertTrue(online.minePdf(copy,1L,operator).getBody().length>0);
        assertEquals("agreement_not_found",reason(()->online.minePdf(copy,2L,operator)));
        assertEquals("agreement_not_found",reason(()->online.minePdf(copy,1L,admin)));
    }
    @Test void aLinkKeepsItsWordingUntilItIsSentAgain(){
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();String token=(String)invite.get("token");
        online.approveTerms(new OperatorOnlineAgreementController.Terms("1. New\nNew wording.",true,"Fixture Director","Director",picture(),false),admin);
        assertEquals(TERMS,online.open(open(token)).getBody().get("terms"));
        String again=(String)controller.reissue(id,request(),admin).get("token");
        assertEquals("invitation_invalid_or_expired",reason(()->online.open(open(token))));
        assertEquals("1. New\nNew wording.",online.open(open(again)).getBody().get("terms"));
    }
    @Test void olderInvitationsAskForANewLinkAndNothingGoesOutUnsigned(){
        String old=(String)paperInvite().get("token");
        assertEquals("ask_for_new_link",reason(()->online.open(open(old))));
        db.update("DELETE FROM operator_terms");
        var other=new OperatorOnboardingController.Invitation(2L,"Other","Other Contact","other@example.invalid","9876543211",7,null,false,"DAILY");
        assertEquals("operator_terms_required",reason(()->controller.invite(other,admin)));
    }
    @Test void tokenIsRandomAndDigestIsNotTheBearer(){
        String a=OperatorOnboardingController.issueToken(),b=OperatorOnboardingController.issueToken();
        assertEquals(43,a.length());assertNotEquals(a,b);
        assertEquals(64,OperatorOnboardingController.digest(a).length());
        assertThrows(ResponseStatusException.class,()->OperatorOnboardingController.digest("invalid"));
    }
}
