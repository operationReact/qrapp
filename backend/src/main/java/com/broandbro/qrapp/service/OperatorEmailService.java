package com.broandbro.qrapp.service;

import java.time.Duration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.core.retry.RetryPolicy;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;
import software.amazon.awssdk.services.ssm.SsmClient;
import software.amazon.awssdk.services.ssm.model.ParameterNotFoundException;

@Service
public class OperatorEmailService {
    private static final String FROM="Bro & Bro <admin@broandbro.in>";
    private static final String KEY_PARAMETER="/broandbro/prod/email/resend-api-key";
    private final Environment environment;
    private final ObjectMapper json=new ObjectMapper();
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
    public OperatorEmailService(Environment environment){this.environment=environment;}
    public boolean enabled(){return environment.matchesProfiles("prod");}
    public String provider(){return environment.getProperty("app.email.provider","resend").trim().toLowerCase(java.util.Locale.ROOT);}
    public record InvitationMail(String recipient,String location,String contact,String link,boolean activation){}
    public static final class NotConfigured extends RuntimeException {}
    public static final class ProviderRejected extends RuntimeException {}
    public String send(InvitationMail mail){
        if(!enabled())throw new NotConfigured();
        return switch(provider()){
            case "resend" -> sendResend(mail);
            case "ses" -> sendSes(mail);
            default -> throw new NotConfigured();
        };
    }
    private String resendKey(){
        // Read only on an explicit send. Never expose or persist the secret in source code.
        try(var client=SsmClient.builder().region(Region.AP_SOUTH_1)
                .overrideConfiguration(c->c.apiCallTimeout(Duration.ofSeconds(7)).retryPolicy(RetryPolicy.none())).build()){
            var response=client.getParameter(r->r.name(KEY_PARAMETER).withDecryption(true));
            String key=response.parameter().value();
            if(key==null||!key.startsWith("re_")||key.contains("\n")||key.contains("\r"))throw new NotConfigured();
            return key;
        }catch(ParameterNotFoundException ex){throw new NotConfigured();}
    }
    private String sendResend(InvitationMail mail){
        String key=resendKey();
        try {
            var request=HttpRequest.newBuilder(URI.create("https://api.resend.com/emails"))
                .timeout(Duration.ofSeconds(10))
                .header("Authorization","Bearer "+key)
                .header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(resendPayload(mail)))).build();
            var response=http.send(request,HttpResponse.BodyHandlers.ofString());
            if(response.statusCode()>=400&&response.statusCode()<500)throw new ProviderRejected();
            if(response.statusCode()<200||response.statusCode()>=300)throw new IllegalStateException("email_provider_unknown");
            var id=json.readTree(response.body()).path("id").asText("");
            if(id.isBlank())throw new IllegalStateException("email_provider_unknown");
            return id;
        }catch(java.io.IOException ex){throw new IllegalStateException("email_provider_unknown");}
        catch(InterruptedException ex){Thread.currentThread().interrupt();throw new IllegalStateException("email_provider_unknown");}
    }
    private String sendSes(InvitationMail mail){
        try(var client=SesV2Client.builder().region(Region.AP_SOUTH_1)
                .overrideConfiguration(c->c.apiCallTimeout(Duration.ofSeconds(10))
                    .apiCallAttemptTimeout(Duration.ofSeconds(8)).retryPolicy(RetryPolicy.none())).build()){
            var response=client.sendEmail(request(mail));
            if(response.messageId()==null||response.messageId().isBlank())throw new IllegalStateException("email_provider_unknown");
            return response.messageId();
        }
    }
    static Map<String,Object> resendPayload(InvitationMail mail){
        return Map.of("from",FROM,"to",List.of(mail.recipient()),"subject",subject(mail),"text",body(mail),"html",html(mail),"reply_to","admin@broandbro.in");
    }
    private static String subject(InvitationMail mail){
        return mail.activation()?"Bro & Bro | Activate your operator account":"Bro & Bro | Food court operator invitation";
    }
    private static String body(InvitationMail mail){
        String action=mail.activation()?"Your operator application has been approved. Set your own password using the secure link below.":"You have been invited to complete the operator onboarding application for the food court below.";
        return "Hello "+mail.contact()+",\n\n"+action+"\n\nFood court: "+mail.location()+"\n\n"+mail.link()+"\n\nThis private link expires and can only be used for its intended purpose. Do not forward it or share your password. If you were not expecting this email, please disregard it.\n\nBro & Bro";
    }
    private static String escape(String s){return s==null?"":s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replace("'","&#39;");}
    static String html(InvitationMail mail){
        String title=mail.activation()?"Activate your operator account":"You're invited to join Bro & Bro";
        String action=mail.activation()?"Activate account":"Complete onboarding";
        String description=mail.activation()?"Your application has been approved. Review your commercial terms and create a secure password.":"Complete your business profile and verify your invited WhatsApp number to continue.";
        // Only our own controller-generated HTTPS links are rendered as action targets.
        String link=mail.link();
        if(link==null||!link.startsWith("https://broandbro.in/operator-onboarding#"))throw new IllegalArgumentException("invalid_onboarding_link");
        return """
            <!doctype html><html lang="en"><body style="margin:0;background:#f8f5f0;color:#24211f;font-family:Arial,sans-serif">
            <table role="presentation" width="100%%" cellspacing="0" cellpadding="20"><tr><td align="center">
            <table role="presentation" width="100%%" style="max-width:560px;background:#fff;border:1px solid #e6ddd2;border-radius:16px" cellspacing="0" cellpadding="24">
            <tr><td style="border-bottom:1px solid #e6ddd2;color:#a52837;font-size:20px;font-weight:bold">BRO &amp; BRO <span style="font-size:11px;color:#756d64">BUSINESS ONBOARDING</span></td></tr>
            <tr><td><h1 style="font-size:24px;line-height:1.25;margin:0 0 20px">%s</h1>
            <p>Hello %s,</p><p style="line-height:1.6">%s</p>
            <p style="padding:12px;background:#f8f5f0;border-radius:8px"><strong>Food court:</strong> %s</p>
            <p style="margin:24px 0"><a href="%s" style="display:inline-block;padding:14px 22px;background:#a52837;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">%s</a></p>
            <p style="font-size:12px;line-height:1.5;color:#756d64">This private link expires. Do not forward it or share your OTP, password or banking credentials. If you were not expecting this message, disregard it.</p>
            <p style="font-size:12px;color:#756d64">If the button does not work, copy the secure link from the plain-text version of this email.</p>
            <p>Bro &amp; Bro Operations</p></td></tr></table></td></tr></table></body></html>
            """.formatted(escape(title),escape(mail.contact()),escape(description),escape(mail.location()),escape(link),escape(action));
    }
    static SendEmailRequest request(InvitationMail mail){
        return SendEmailRequest.builder().fromEmailAddress(FROM)
            .destination(d->d.toAddresses(mail.recipient())).replyToAddresses("admin@broandbro.in")
            .content(c->c.simple(m->m.subject(x->x.charset("UTF-8").data(subject(mail)))
                .body(b->b.text(t->t.charset("UTF-8").data(body(mail))).html(h->h.charset("UTF-8").data(html(mail)))))).build();
    }
}
