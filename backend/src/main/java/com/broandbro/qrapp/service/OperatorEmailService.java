package com.broandbro.qrapp.service;

import java.time.Duration;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.core.retry.RetryPolicy;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;

@Service
public class OperatorEmailService {
    private final Environment environment;
    public OperatorEmailService(Environment environment){this.environment=environment;}
    public boolean enabled(){return environment.matchesProfiles("prod");}
    public record InvitationMail(String recipient,String location,String contact,String link,boolean activation){}
    public String send(InvitationMail mail){
        if(!enabled())throw new IllegalStateException("email_delivery_disabled");
        try(var client=SesV2Client.builder().region(Region.AP_SOUTH_1)
                .overrideConfiguration(c->c.apiCallTimeout(Duration.ofSeconds(10))
                    .apiCallAttemptTimeout(Duration.ofSeconds(8)).retryPolicy(RetryPolicy.none())).build()){
            var response=client.sendEmail(request(mail));
            if(response.messageId()==null||response.messageId().isBlank())throw new IllegalStateException("email_provider_unknown");
            return response.messageId();
        }
    }
    static SendEmailRequest request(InvitationMail mail){
        String subject=mail.activation()?"Bro & Bro | Activate your operator account":"Bro & Bro | Food court operator invitation";
        String action=mail.activation()?"Your operator application has been approved. Set your own password using the secure link below.":"You have been invited to complete the operator onboarding application for the food court below.";
        String body="Hello "+mail.contact()+",\n\n"+action+"\n\nFood court: "+mail.location()+"\n\n"+mail.link()+"\n\nThis private link expires and can only be used for its intended purpose. Do not forward it or share your password. If you were not expecting this email, please disregard it.\n\nBro & Bro";
        return SendEmailRequest.builder().fromEmailAddress("Bro & Bro <onboarding@broandbro.in>")
            .destination(d->d.toAddresses(mail.recipient()))
            .content(c->c.simple(m->m.subject(x->x.charset("UTF-8").data(subject))
                .body(b->b.text(t->t.charset("UTF-8").data(body))))).build();
    }
}
