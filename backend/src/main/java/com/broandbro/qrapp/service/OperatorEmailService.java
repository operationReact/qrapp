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
    private static final String FROM="Bro & Bro Onboarding <onboarding@broandbro.in>";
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
        return Map.of("from",FROM,"to",List.of(mail.recipient()),"subject",subject(mail),"text",body(mail),"html",html(mail));
    }
    private static String subject(InvitationMail mail){
        return mail.activation()?"Bro & Bro | Activate your operator account":"Bro & Bro | Food court operator invitation";
    }
    private static String body(InvitationMail mail){
        String action=mail.activation()?"Your operator application has been approved. Set your own password using the secure link below.":"You have been invited to complete the operator onboarding application for the food court below.";
        return "Hello "+mail.contact()+",\n\n"+action+"\n\nFood court: "+mail.location()+"\n\n"+mail.link()+"\n\nThis private link expires and can only be used for its intended purpose. Do not forward it or share your password. If you were not expecting this email, please disregard it.\n\nBro & Bro";
    }
    private static String escape(String value){
        return value==null?"":value.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replace("'","&#39;");
    }
    static String html(InvitationMail mail){
        String title=mail.activation()?"Activate your operator account":"Welcome to Bro & Bro";
        String description=mail.activation()?"Your application has been approved. Review your commercial terms and create your password.":"You have been invited to manage a Bro &amp; Bro food court. Complete your application so our team can review your business details.";
        String button=mail.activation()?"Activate account":"Start onboarding";
        return """
          <html><body style="margin:0;background:#f8f5f0;font-family:Arial,sans-serif;color:#292524">
          <table role="presentation" width="100%%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
          <table role="presentation" width="100%%" style="max-width:560px;background:white;border:1px solid #e7e0d8;border-radius:16px" cellspacing="0" cellpadding="0">
          <tr><td style="padding:24px 28px;border-bottom:1px solid #e7e0d8"><strong style="color:#a31d32;font-size:19px;letter-spacing:1px">BRO &amp; BRO</strong><br><span style="font-size:12px;color:#78716c">OPERATOR PARTNERSHIPS</span></td></tr>
          <tr><td style="padding:28px"><h1 style="font-size:25px;margin:0 0 20px">%s</h1><p>Hello %s,</p>
          <p style="line-height:1.6">%s</p><p style="background:#f8f5f0;border-radius:10px;padding:16px"><span style="font-size:12px;color:#78716c">ASSIGNED FOOD COURT</span><br><strong>%s</strong></p>
          <p style="margin:28px 0"><a href="%s" style="display:inline-block;padding:14px 22px;background:#a31d32;color:white;border-radius:8px;text-decoration:none;font-weight:bold">%s</a></p>
          <p style="font-size:13px;line-height:1.5;color:#57534e">If the button does not work, copy this link into your browser:<br><span style="overflow-wrap:anywhere">%s</span></p>
          <p style="font-size:12px;line-height:1.6;color:#78716c">This private link expires. Do not forward it or share passwords or OTPs. If you did not expect this message, disregard it.</p></td></tr>
          <tr><td style="padding:18px 28px;border-top:1px solid #e7e0d8;font-size:12px;color:#78716c">Bro &amp; Bro · Operator onboarding</td></tr>
          </table></td></tr></table></body></html>
          """.formatted(title,escape(mail.contact()),description,escape(mail.location()),escape(mail.link()),button,escape(mail.link()));
    }
    static SendEmailRequest request(InvitationMail mail){
        return SendEmailRequest.builder().fromEmailAddress("Bro & Bro <admin@broandbro.in>")
            .destination(d->d.toAddresses(mail.recipient()))
            .content(c->c.simple(m->m.subject(x->x.charset("UTF-8").data(subject(mail)))
                .body(b->b.text(t->t.charset("UTF-8").data(body(mail))).html(h->h.charset("UTF-8").data(html(mail)))))).build();
    }
}
