package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.service.WhatsAppOtpService;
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
    private WhatsAppOtpService otp;
    @BeforeEach void onboarding() throws Exception {
        try(var in=new ClassPathResource("db/migration/V180__operator_invitation_onboarding.sql").getInputStream()){
            db.execute(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        try(var in=new ClassPathResource("db/migration/V181__operator_onboarding_verification.sql").getInputStream()){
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
        otp=mock(WhatsAppOtpService.class);
        controller=new OperatorOnboardingController(db,users,encoder,otp);
    }
    private OperatorOnboardingController.Invitation request(){
        return new OperatorOnboardingController.Invitation(1L,"Fixture Services","Fixture Contact","test@example.invalid","9876543210",7);
    }
    private OperatorOnboardingController.Application form(String token){
        return new OperatorOnboardingController.Application(token,"Fixture Services","Fixture","LLP","Fixture address",null,"12345678901234","UNREGISTERED",true);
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
        assertEquals("SENT",controller.requestOtp(new OperatorOnboardingController.Token(token)).get("status"));
        assertEquals("VERIFIED",controller.verifyOtp(new OperatorOnboardingController.VerifyPhone(token,"123456")).get("status"));
        verify(otp).verifyOperatorOnboardingOtp("+919876543210","123456",OperatorOnboardingController.digest(token));
        controller.submit(form(token));assertThrows(ResponseStatusException.class,()->controller.submit(form(token)));
        verify(users,never()).saveAndFlush(any(User.class));
        var result=controller.approve(id,approval(),admin);String activation=(String)result.get("token");
        assertNotEquals(token,activation);
        assertEquals(0,db.queryForObject("SELECT count(*) FROM location_operating_model_revision",Integer.class));
        assertThrows(ResponseStatusException.class,()->controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",false)));
        assertEquals("Fixture Services",controller.activation(new OperatorOnboardingController.Token(activation)).get("legalName"));
        assertEquals("ACTIVE",controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",true)).get("status"));
        assertEquals("OPERATOR_MANAGED",db.queryForObject("SELECT operating_model FROM location_operating_model_revision WHERE location_id=1",String.class));
        assertEquals(100L,db.queryForObject("SELECT user_id FROM food_court_operator_user WHERE user_id=100",Long.class));
        assertThrows(ResponseStatusException.class,()->controller.activate(new OperatorOnboardingController.Activation(activation,"long-fixture-password",true)));
        assertEquals(5,db.queryForObject("SELECT count(*) FROM operator_onboarding_audit WHERE onboarding_id=?",Integer.class,id));
    }
    @Test void expiredRevokedAndReissuedLinksCannotBeUsed(){
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();String first=(String)invite.get("token");
        db.update("UPDATE operator_onboarding SET invite_expires_at=now()-interval '1 hour' WHERE id=?",id);
        assertThrows(ResponseStatusException.class,()->controller.submit(form(first)));
        String second=(String)controller.reissue(id,admin).get("token");
        controller.verifyOtp(new OperatorOnboardingController.VerifyPhone(second,"123456"));
        controller.submit(form(second));
        String correction=(String)controller.changes(id,new OperatorOnboardingController.Review("Correct registration"),admin).get("token");
        assertEquals("Correct registration",controller.application(new OperatorOnboardingController.Token(correction)).get("review_note"));
        controller.revoke(id,admin);
        assertThrows(ResponseStatusException.class,()->controller.submit(form(correction)));
        verify(users,never()).saveAndFlush(any(User.class));
    }
    @Test void staleLocationCannotBeApproved(){
        var invite=controller.invite(request(),admin);long id=((Number)invite.get("id")).longValue();
        controller.verifyOtp(new OperatorOnboardingController.VerifyPhone((String)invite.get("token"),"123456"));
        controller.submit(form((String)invite.get("token")));agreement(1,8,5);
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
