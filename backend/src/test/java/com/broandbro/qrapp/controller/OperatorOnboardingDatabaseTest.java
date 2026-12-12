package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.repository.UserRepository;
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
        try(var in=new ClassPathResource("db/migration/V189__agreement_lifecycle_provider.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        db.execute("ALTER TABLE users ADD COLUMN default_location_id BIGINT, ADD COLUMN role TEXT, ADD COLUMN active BOOLEAN DEFAULT true, ADD COLUMN token TEXT, ADD COLUMN is_admin BOOLEAN DEFAULT false, ADD COLUMN is_super_user BOOLEAN DEFAULT false, ADD COLUMN phone TEXT, ADD COLUMN must_change_password BOOLEAN DEFAULT false");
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
    }
    private OperatorOnboardingController.Invitation request(){
        return new OperatorOnboardingController.Invitation(1L,"Fixture Services","Fixture Contact","test@example.invalid","9876543210",7);
    }
    private OperatorOnboardingController.Application form(String token){
        return new OperatorOnboardingController.Application(token,"Fixture Services","Fixture","LLP","Fixture address",null,"12345678901234",true,"Fixture Services","Fixture Bank","000000123456","000000123456","TEST0123456");
    }
    private OperatorOnboardingController.Approval approval(){
        return new OperatorOnboardingController.Approval(new BigDecimal("5.00"),new BigDecimal("8.00"),"WEEKLY","AGREEMENT-TEST",true);
    }
    @Test void invitationReviewActivationAndLocationAssignment(){
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();String token=(String)invite.get("token");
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
        var agreements=new OperatorAgreementController(db);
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
        var lifecycle=new AgreementLifecycleController(db,agreements);
        var renewal=new AgreementLifecycleController.Request(agreementId,"RENEWAL","Fixture renewal",today.plusMonths(1));
        assertThrows(ResponseStatusException.class,()->lifecycle.requestMine(operatorAuth,2L,renewal));
        long requestId=((Number)lifecycle.requestMine(operatorAuth,1L,renewal).get("id")).longValue();
        assertThrows(ResponseStatusException.class,()->lifecycle.requestMine(operatorAuth,1L,renewal));
        assertEquals(1,lifecycle.mine(operatorAuth,1L).size());
        assertTrue(lifecycle.mine(operatorAuth,2L).isEmpty());
        lifecycle.review(admin,requestId,new AgreementLifecycleController.Decision("IN_REVIEW","fixture review",true));
        lifecycle.review(admin,requestId,new AgreementLifecycleController.Decision("RESOLVED","fixture disposition only",true));
        assertEquals("EXECUTION_RECORDED",db.queryForObject("SELECT state FROM operator_agreement WHERE id=?",String.class,agreementId));
        assertEquals(3,db.queryForObject("SELECT count(*) FROM agreement_lifecycle_audit WHERE request_id=?",Integer.class,requestId));
        assertDoesNotThrow(lifecycle::expiry);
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
        assertThrows(ResponseStatusException.class,()->operating.accountStatus(operatorId,100L,true));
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
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();String first=(String)invite.get("token");
        db.update("UPDATE operator_onboarding SET invite_expires_at=now()-interval '1 hour' WHERE id=?",id);
        assertThrows(ResponseStatusException.class,()->controller.submit(form(first)));
        String second=(String)controller.reissue(id,admin).get("token");
        controller.submit(form(second));
        String correction=(String)controller.changes(id,new OperatorOnboardingController.Review("Correct registration"),admin).get("token");
        assertEquals("Correct registration",controller.application(new OperatorOnboardingController.Token(correction)).get("review_note"));
        controller.revoke(id,admin);
        assertThrows(ResponseStatusException.class,()->controller.submit(form(correction)));
        verify(users,never()).saveAndFlush(any(User.class));
    }
    @Test void staleLocationCannotBeApproved(){
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();
        controller.submit(form((String)invite.get("token")));controller.verifyBank(id,new OperatorOnboardingController.BankVerification("verified-fixture"),admin);agreement(1,8,5);
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        verify(users,never()).saveAndFlush(any(User.class));
    }
    @Test void tokenIsRandomAndDigestIsNotTheBearer(){
        String a=OperatorOnboardingController.issueToken(),b=OperatorOnboardingController.issueToken();
        assertEquals(43,a.length());assertNotEquals(a,b);
        assertEquals(64,OperatorOnboardingController.digest(a).length());
        assertThrows(ResponseStatusException.class,()->OperatorOnboardingController.digest("invalid"));
    }
}
