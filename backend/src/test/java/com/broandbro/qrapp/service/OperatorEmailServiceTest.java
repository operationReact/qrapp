package com.broandbro.qrapp.service;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class OperatorEmailServiceTest {
    private static OperatorEmailService.InvitationMail operator(boolean activation,String note){
        return new OperatorEmailService.InvitationMail("fixture@example.invalid","Mindspace","Asha <Rao>","https://broandbro.in/operator-onboarding#mode="+(activation?"activate":"apply")+"&token=fixture",activation,
            activation?java.util.List.of():java.util.List.of("accounts@example.invalid"),"Fixture <Foods>","5 January",note,LOOK);
    }
    @Test void operatorInvitationExplainsThePayWithoutOurFees(){
        var mail=operator(false,null);var payload=OperatorEmailService.resendPayload(OperatorEmailService.message(mail));
        String text=payload.get("text").toString(),html=payload.get("html").toString();
        assertEquals("Bro & Bro <onboarding@broandbro.in>",payload.get("from"));
        assertEquals(java.util.List.of("fixture@example.invalid"),payload.get("to"));
        assertEquals(java.util.List.of("accounts@example.invalid"),payload.get("cc"));
        assertTrue(text.contains(mail.link())&&text.contains("\u20B940")&&text.contains("5 January"));
        assertTrue(html.contains("Fixture &lt;Foods&gt;")&&!html.contains("<Foods>")&&html.contains("operator-start.png"));
        for(String word:java.util.List.of("7%","10%","revenue share","platform fee"))assertFalse((html+text).toLowerCase().contains(word),word);
        assertNotNull(OperatorEmailService.request(OperatorEmailService.message(mail)).content().simple().body().html());
    }
    @Test void operatorCorrectionShowsTheNoteAndApprovalIsNeverCopied(){
        var fix=OperatorEmailService.message(operator(false,"Check the <address>"));
        assertTrue(fix.text().contains("Check the <address>")&&fix.html().contains("Check the &lt;address&gt;"));
        var approved=OperatorEmailService.resendPayload(OperatorEmailService.message(operator(true,null)));
        assertFalse(approved.containsKey("cc"));
        assertTrue(approved.get("subject").toString().contains("Set your password")&&approved.get("text").toString().contains("mode=activate"));
        var signed=OperatorEmailService.resendPayload(OperatorEmailService.message(new OperatorEmailService.OperatorSignedMail("fixture@example.invalid",java.util.List.of(),"Asha","Fixture","Mindspace","agreement.pdf",new byte[]{1,2,3},LOOK)));
        assertEquals(java.util.List.of(java.util.Map.of("filename","agreement.pdf","content","AQID")),signed.get("attachments"));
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
    private static final OperatorEmailService.Look LOOK=new OperatorEmailService.Look("https://api.example.invalid/art/abc/","Fixture <Owner>","Designated Partner");
    @Test void suggestionsComeToUsAndTheAnswerGoesBackWithALink(){
        var ours=OperatorEmailService.message(new OperatorEmailService.SuggestionsMail("Fixture\nSpaces","Asha Rao","asha@example.invalid",java.util.List.<String[]>of(new String[]{"1. Notice","60 days please"})));
        assertEquals("admin@broandbro.in",ours.recipient());
        assertEquals("asha@example.invalid",ours.replyTo());
        assertFalse(ours.subject().contains("\n"));
        assertTrue(ours.text().contains("1. Notice\n60 days please"));
        var answer=OperatorEmailService.message(new OperatorEmailService.AnswerMail("asha@example.invalid",java.util.List.of("legal@example.invalid"),"Asha <Rao>","Fixture","https://broandbro.in/partner-onboarding#token=abc","4 January",1,1,LOOK));
        assertTrue(answer.text().contains("We agreed to 1")&&answer.text().contains("#token=abc")&&answer.html().contains("#token=abc"));
        assertTrue(answer.text().contains("We've signed the new wording."));
        assertFalse(answer.html().contains("<Owner>"));
    }
    private static OperatorEmailService.PriceChange change(String name,String cost,String profit,String newCost,String newProfit,String note){
        return new OperatorEmailService.PriceChange(name,new java.math.BigDecimal(cost),new java.math.BigDecimal(profit),new java.math.BigDecimal(newCost),new java.math.BigDecimal(newProfit),note);
    }
    @Test void menuReviewListsEachChangeInCostAndProfitOnly(){
        var mail=OperatorEmailService.message(new OperatorEmailService.MenuReviewMail("cook@example.invalid","Ravi Kumar","Mindspace\n",12,java.util.List.of(
            change("Veg <Biryani>","50.00","60.00","45.00","40.00","Similar counters\nsell this for less"),change("Tea","10.50","50.00","10.50","50.00","Is this 100 ml?"))));
        assertEquals("cook@example.invalid",mail.recipient());
        assertEquals("admin@broandbro.in",mail.replyTo());
        assertFalse(mail.subject().contains("\n"));
        assertTrue(mail.subject().contains("2 items"));
        assertTrue(mail.text().contains("Hello Ravi,"));
        assertTrue(mail.text().contains("You sent: Cost ₹50, profit 60% (₹30)\nWe suggest: Cost ₹45, profit 40% (₹18)\nWhy: Similar counters"));
        assertTrue(mail.text().contains("The other 10 items are fine as they are."));
        assertEquals(1,mail.text().split("We suggest:",-1).length-1,"A note alone is not shown as a change of numbers");
        assertTrue(mail.html().contains("Veg &lt;Biryani&gt;")&&!mail.html().contains("<img"));
        assertFalse(mail.text().toLowerCase().contains("selling price"));
    }
    @Test void partnerInvitationHasALinkInBothFormatsAndEscapesNames(){
        var link="https://broandbro.in/partner-onboarding#token=fixture";
        var mail=OperatorEmailService.message(new OperatorEmailService.PartnerMail("fixture@example.invalid",java.util.List.of("accounts@example.invalid"),"Asha Rao","A <b>& Co",java.util.List.of("Mindspace","Tower B"),link,"3 January",false,LOOK));
        var payload=OperatorEmailService.resendPayload(mail);
        String html=payload.get("html").toString(),text=payload.get("text").toString();
        assertTrue(text.contains(link)&&text.contains("Fixture <Owner>")&&text.contains("3 January"));
        assertTrue(html.contains("href=\""+link+"\""));
        assertTrue(html.contains("A &lt;b&gt;&amp; Co")&&!html.contains("A <b>& Co"));
        assertTrue(html.contains("Fixture &lt;Owner&gt;"));
        assertTrue(html.contains("<b>Mindspace and Tower B</b>"));
        assertTrue(html.contains("src=\"https://api.example.invalid/art/abc/invite.gif\""));
        for(String word:java.util.List.of("commission","payout","statement"))assertFalse((html+text).toLowerCase().contains(word),word);
        assertEquals("Bro & Bro <onboarding@broandbro.in>",payload.get("from"));
        assertEquals("admin@broandbro.in",payload.get("reply_to"));
        assertEquals(java.util.List.of("accounts@example.invalid"),payload.get("cc"));
        assertEquals("Asha, we're excited to partner with A <b>& Co",payload.get("subject"));
        assertNotNull(OperatorEmailService.request(mail).content().simple().body().html());
        assertFalse(payload.containsKey("attachments"));
    }
    @Test void signedAgreementIsAttachedAndSaysTheLoginComesLater(){
        var payload=OperatorEmailService.resendPayload(OperatorEmailService.message(new OperatorEmailService.SignedAgreementMail("fixture@example.invalid",java.util.List.of(),"Asha","A",java.util.List.of("Mindspace"),"agreement.pdf",new byte[]{1,2,3},new OperatorEmailService.Look(null,null,null))));
        assertEquals(java.util.List.of(java.util.Map.of("filename","agreement.pdf","content","AQID")),payload.get("attachments"));
        assertFalse(payload.containsKey("cc"));
        assertTrue(payload.get("text").toString().contains("once the food court is open"));
        assertTrue(payload.get("html").toString().contains("https://broandbro.in/email/partner-open.png"),"a plain picture when none was drawn");
    }
    @Test void theLoginEmailIsNeverCopied(){
        var payload=OperatorEmailService.resendPayload(OperatorEmailService.message(new OperatorEmailService.LoginMail("fixture@example.invalid","Asha","A",java.util.List.of("Mindspace"),"+910000000021","abCd-efGh-jkMn",7,LOOK)));
        assertFalse(payload.containsKey("cc"));
        assertTrue(payload.get("html").toString().contains("abCd-efGh-jkMn")&&payload.get("text").toString().contains("abCd-efGh-jkMn"));
        assertFalse(payload.get("subject").toString().contains("abCd"));
        var own=OperatorEmailService.resendPayload(OperatorEmailService.message(new OperatorEmailService.LoginMail("fixture@example.invalid","Asha","A",java.util.List.of("Mindspace"),"+910000000021",null,7,LOOK)));
        assertFalse(own.get("text").toString().contains("First password"));
    }
}
