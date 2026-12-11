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
    private com.broandbro.qrapp.whatsapp.WhatsAppCloudApiClient whatsapp;
    @BeforeEach void onboarding() throws Exception {
        try(var in=new ClassPathResource("db/migration/V180__operator_invitation_onboarding.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V181__operator_onboarding_mobile_verification.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V182__operator_onboarding_secure_kyc.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        db.queryForObject("SELECT setval(pg_get_serial_sequence('food_court_operator','id'),2)",Long.class);
        users=mock(UserRepository.class);PasswordEncoder encoder=mock(PasswordEncoder.class);admin=mock(Authentication.class);
        when(admin.getName()).thenReturn("super-admin-test");
        when(users.findByPhone(anyString())).thenReturn(Optional.empty());
        when(encoder.encode(anyString())).thenReturn("fixture-encoded");
        when(users.saveAndFlush(any(User.class))).thenAnswer(invocation->{
            User user=invocation.getArgument(0);
            assertEquals(UserRole.OPERATOR_ADMIN,user.getRole());
            assertFalse(user.getIsAdmin());assertFalse(user.getIsSuperUser());assertEquals("fixture-encoded",user.getPassword());
            user.setId(100L);db.update("INSERT INTO users(id) VALUES (?)",user.getId());return user;
        });
        whatsapp=mock(com.broandbro.qrapp.whatsapp.WhatsAppCloudApiClient.class);
        when(encoder.matches(eq("123456"),anyString())).thenReturn(true);
        var crypto=mock(com.broandbro.qrapp.service.OperatorKycCryptoService.class);
        when(crypto.seal(anyLong(),any())).thenReturn("fixture-encrypted");
        when(crypto.open(anyLong(),anyString())).thenReturn(new com.broandbro.qrapp.service.OperatorKycCryptoService.Details("ABCDE1234F","Fixture Services","1234567890","ABCD0123456","Fixture Bank"));
        controller=new OperatorOnboardingController(db,users,encoder,whatsapp,crypto);
    }
    private OperatorOnboardingController.Invitation request(){
        return new OperatorOnboardingController.Invitation(1L,"Fixture Services","Fixture Contact","test@example.invalid","9876543210",7);
    }
    private void verifyPhone(String token){
        db.update("UPDATE operator_onboarding SET phone_verified_at=now(),verified_invite_hash=invite_hash WHERE invite_hash=?",OperatorOnboardingController.digest(token));
    }
    private OperatorOnboardingController.Application form(String token){
        return new OperatorOnboardingController.Application(token,"Fixture Services","Fixture","LLP","Fixture address",null,"12345678901234",true,"UNREGISTERED","Below threshold","ABCDE1234F","Fixture Services","1234567890","1234567890","ABCD0123456","Fixture Bank");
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
        assertThrows(ResponseStatusException.class,()->controller.submit(form(token)));
        verifyPhone(token);controller.submit(form(token));assertThrows(ResponseStatusException.class,()->controller.submit(form(token)));
        verify(users,never()).saveAndFlush(any(User.class));
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        controller.kycReview(id,admin);
        controller.verifyBank(id,new OperatorOnboardingController.BankReview("fixture bank proof",true),admin);
        var result=controller.approve(id,approval(),admin);String activation=(String)result.get("token");
        assertNotEquals(token,activation);
        assertEquals(0,db.queryForObject("SELECT count(*) FROM location_operating_model_revision",Integer.class));
        assertThrows(ResponseStatusException.class,()->controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",false)));
        assertEquals("Fixture Services",controller.activation(new OperatorOnboardingController.Token(activation)).get("legalName"));
        assertEquals("ACTIVE",controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",true)).get("status"));
        assertEquals("OPERATOR_MANAGED",db.queryForObject("SELECT operating_model FROM location_operating_model_revision WHERE location_id=1",String.class));
        assertEquals(100L,db.queryForObject("SELECT user_id FROM food_court_operator_user WHERE user_id=100",Long.class));
        assertThrows(ResponseStatusException.class,()->controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",true)));
        assertEquals(6,db.queryForObject("SELECT count(*) FROM operator_onboarding_audit WHERE onboarding_id=?",Integer.class,id));
    }
    @Test void expiredRevokedAndReissuedLinksCannotBeUsed(){
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();String first=(String)invite.get("token");
        db.update("UPDATE operator_onboarding SET invite_expires_at=now()-interval '1 hour' WHERE id=?",id);
        assertThrows(ResponseStatusException.class,()->controller.submit(form(first)));
        String second=(String)controller.reissue(id,admin).get("token");
        verifyPhone(second);controller.submit(form(second));
        String correction=(String)controller.changes(id,new OperatorOnboardingController.Review("Correct registration"),admin).get("token");
        assertEquals("Correct registration",controller.application(new OperatorOnboardingController.Token(correction)).get("review_note"));
        controller.revoke(id,admin);
        assertThrows(ResponseStatusException.class,()->controller.submit(form(correction)));
        verify(users,never()).saveAndFlush(any(User.class));
    }
    @Test void staleLocationCannotBeApproved(){
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();
        verifyPhone((String)invite.get("token"));controller.submit(form((String)invite.get("token")));controller.kycReview(id,admin);controller.verifyBank(id,new OperatorOnboardingController.BankReview("fixture bank proof",true),admin);agreement(1,8,5);
        assertThrows(ResponseStatusException.class,()->controller.approve(id,approval(),admin));
        verify(users,never()).saveAndFlush(any(User.class));
    }
    @Test void otpVerificationRequiresValidCodeAndCurrentInvitation(){
        var invite=controller.invite(request(),admin);String token=(String)invite.get("token");long id=((Number)invite.get("id")).longValue();
        assertEquals(200,controller.requestOtp(new OperatorOnboardingController.Token(token)).getStatusCode().value());
        assertEquals(429,controller.requestOtp(new OperatorOnboardingController.Token(token)).getStatusCode().value());
        assertEquals(400,controller.verifyOtp(new OperatorOnboardingController.VerifyOtp(token,"000000")).getStatusCode().value());
        assertEquals(1,db.queryForObject("SELECT attempts FROM operator_onboarding_otp WHERE onboarding_id=?",Integer.class,id));
        assertEquals(200,controller.verifyOtp(new OperatorOnboardingController.VerifyOtp(token,"123456")).getStatusCode().value());
        assertEquals(true,controller.application(new OperatorOnboardingController.Token(token)).get("phoneVerified"));
        String next=(String)controller.reissue(id,admin).get("token");
        assertEquals(false,controller.application(new OperatorOnboardingController.Token(next)).get("phoneVerified"));
        assertThrows(ResponseStatusException.class,()->controller.submit(form(next)));
    }
    @Test void tokenIsRandomAndDigestIsNotTheBearer(){
        String a=OperatorOnboardingController.issueToken(),b=OperatorOnboardingController.issueToken();
        assertEquals(43,a.length());assertNotEquals(a,b);
        assertEquals(64,OperatorOnboardingController.digest(a).length());
        assertThrows(ResponseStatusException.class,()->OperatorOnboardingController.digest("invalid"));
    }
}
