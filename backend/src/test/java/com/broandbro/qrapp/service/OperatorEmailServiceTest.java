package com.broandbro.qrapp.service;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class OperatorEmailServiceTest {
    @Test void constructsSingleRecipientTransactionalMessage(){
        var mail=new OperatorEmailService.InvitationMail("fixture@example.invalid","Mindspace","Fixture","https://broandbro.in/operator-onboarding#mode=apply&token=fixture",false);
        var request=OperatorEmailService.request(mail);
        assertEquals("Bro & Bro <admin@broandbro.in>",request.fromEmailAddress());
        assertEquals(java.util.List.of("fixture@example.invalid"),request.destination().toAddresses());
        assertTrue(request.content().simple().body().text().data().contains(mail.link()));
        assertTrue(request.content().simple().subject().data().contains("invitation"));
    }
    @Test void resendUsesSameApprovedSenderAndRecipient(){
        var mail=new OperatorEmailService.InvitationMail("fixture@example.invalid","Mindspace","Fixture","https://broandbro.in/operator-onboarding#mode=activate&token=fixture",true);
        var payload=OperatorEmailService.resendPayload(mail);
        assertEquals("Bro & Bro <admin@broandbro.in>",payload.get("from"));
        assertEquals(java.util.List.of(mail.recipient()),payload.get("to"));
        assertTrue(payload.get("text").toString().contains(mail.link()));
        assertTrue(payload.get("subject").toString().contains("Activate"));
    }
    @Test void providerDefaultsToResendAndSesIsExplicit(){
        var environment=new MockEnvironment();environment.setActiveProfiles("prod");
        var service=new OperatorEmailService(environment);
        assertEquals("resend",service.provider());
        environment.setProperty("app.email.provider","ses");
        assertEquals("ses",service.provider());
        environment.setProperty("app.email.provider","unknown");
        assertThrows(OperatorEmailService.NotConfigured.class,()->service.send(null));
    }
    @Test void localProfileCannotSendEmail(){
        var environment=new MockEnvironment();environment.setActiveProfiles("local");
        var service=new OperatorEmailService(environment);
        assertFalse(service.enabled());
        assertThrows(OperatorEmailService.NotConfigured.class,()->service.send(null));
    }
    @Test void partnerInvitationHasALinkInBothFormatsAndEscapesNames(){
        var link="https://broandbro.in/partner-onboarding#token=fixture";
        var mail=OperatorEmailService.message(new OperatorEmailService.PartnerMail("fixture@example.invalid","Asha","A <b>& Co",java.util.List.of("Mindspace"),link,7));
        var payload=OperatorEmailService.resendPayload(mail);
        assertTrue(payload.get("text").toString().contains(link));
        assertTrue(payload.get("html").toString().contains("href=\""+link+"\""));
        assertFalse(payload.get("html").toString().contains("<b>"));
        assertTrue(payload.get("subject").toString().contains("Mindspace"));
        assertNotNull(OperatorEmailService.request(mail).content().simple().body().html());
        assertFalse(payload.containsKey("attachments"));
    }
    @Test void signedAgreementIsAttached(){
        var payload=OperatorEmailService.resendPayload(OperatorEmailService.message(new OperatorEmailService.SignedAgreementMail("fixture@example.invalid","Asha","A","BB-PRT-1-1.pdf",new byte[]{1,2,3})));
        assertEquals(java.util.List.of(java.util.Map.of("filename","BB-PRT-1-1.pdf","content","AQID")),payload.get("attachments"));
    }
}
