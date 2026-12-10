package com.broandbro.qrapp.service;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class OperatorEmailServiceTest {
    @Test void constructsSingleRecipientTransactionalMessage(){
        var mail=new OperatorEmailService.InvitationMail("fixture@example.invalid","Mindspace","Fixture","https://broandbro.in/operator-onboarding#mode=apply&token=fixture",false);
        var request=OperatorEmailService.request(mail);
        assertEquals("Bro & Bro <onboarding@broandbro.in>",request.fromEmailAddress());
        assertEquals(java.util.List.of("fixture@example.invalid"),request.destination().toAddresses());
        assertTrue(request.content().simple().body().text().data().contains(mail.link()));
        assertTrue(request.content().simple().subject().data().contains("invitation"));
    }
    @Test void localProfileCannotSendEmail(){
        var environment=new MockEnvironment();environment.setActiveProfiles("local");
        var service=new OperatorEmailService(environment);
        assertFalse(service.enabled());
        assertThrows(IllegalStateException.class,()->service.send(null));
    }
}
