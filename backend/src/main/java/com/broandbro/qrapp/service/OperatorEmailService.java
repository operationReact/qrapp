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
    public record PartnerMail(String recipient,String contact,String partner,List<String> locations,String link,int validDays){}
    public record SignedAgreementMail(String recipient,String contact,String partner,String fileName,byte[] pdf){}
    record Message(String recipient,String subject,String text,String html,String fileName,byte[] file){}
    public String send(InvitationMail mail){return deliver(()->message(mail));}
    public String sendPartnerInvitation(PartnerMail mail){return deliver(()->message(mail));}
    public String sendSignedAgreement(SignedAgreementMail mail){
        if(!"resend".equals(provider()))throw new NotConfigured(); // Only this provider is set up for attachments.
        return deliver(()->message(mail));
    }
    private String deliver(java.util.function.Supplier<Message> mail){
        if(!enabled())throw new NotConfigured();
        return switch(provider()){
            case "resend" -> sendResend(mail.get());
            case "ses" -> sendSes(mail.get());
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
    private String sendResend(Message mail){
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
    private String sendSes(Message mail){
        try(var client=SesV2Client.builder().region(Region.AP_SOUTH_1)
                .overrideConfiguration(c->c.apiCallTimeout(Duration.ofSeconds(10))
                    .apiCallAttemptTimeout(Duration.ofSeconds(8)).retryPolicy(RetryPolicy.none())).build()){
            var response=client.sendEmail(request(mail));
            if(response.messageId()==null||response.messageId().isBlank())throw new IllegalStateException("email_provider_unknown");
            return response.messageId();
        }
    }
    static Map<String,Object> resendPayload(InvitationMail mail){return resendPayload(message(mail));}
    static Map<String,Object> resendPayload(Message mail){
        var payload=new java.util.LinkedHashMap<String,Object>(Map.of("from",FROM,"to",List.of(mail.recipient()),"subject",mail.subject(),"text",mail.text()));
        if(mail.html()!=null)payload.put("html",mail.html());
        if(mail.file()!=null)payload.put("attachments",List.of(Map.of("filename",mail.fileName(),"content",java.util.Base64.getEncoder().encodeToString(mail.file()))));
        return payload;
    }
    private static Message message(InvitationMail mail){return new Message(mail.recipient(),subject(mail),body(mail),null,null,null);}
    static Message message(PartnerMail mail){
        String places=String.join(", ",mail.locations());
        String ask="Bro & Bro would like to welcome "+mail.partner()+" as a partner at "+places+". Bro & Bro has already signed the agreement. Please read it, add your company details and sign online. It takes about 5 minutes.";
        String expiry="This private link works for "+mail.validDays()+" days. Please don't forward it.";
        String ignore="Questions? Reply to this email. If you weren't expecting it, you can ignore it.";
        String text="Hello "+mail.contact()+",\n\n"+ask+"\n\nRead and sign the agreement:\n"+mail.link()+"\n\n"+expiry+"\n"+ignore+"\n\nBro & Bro";
        String html=layout(mail.contact(),"<p style=\"margin:0 0 22px;font-size:16px;line-height:1.5\">"+escape(ask)+"</p><a href=\""+escape(mail.link())+"\" style=\"display:inline-block;padding:14px 22px;border-radius:10px;background:#d90f35;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none\">Read and sign</a>"
            +"<p style=\"margin:22px 0 0;font-size:14px;line-height:1.5;color:#6a5f61\">"+escape(expiry)+" "+escape(ignore)+"</p>");
        return new Message(mail.recipient(),"Bro & Bro | Your partner agreement for "+places.replaceAll("[\\r\\n]"," "),text,html,null,null);
    }
    static Message message(SignedAgreementMail mail){
        String thanks="Thank you for signing. The agreement between "+mail.partner()+" and Bro & Bro is attached, signed by both sides. Please keep it for your records.";
        String help="Questions? Reply to this email.";
        return new Message(mail.recipient(),"Bro & Bro | Your signed partner agreement","Hello "+mail.contact()+",\n\n"+thanks+"\n\n"+help+"\n\nBro & Bro",
            layout(mail.contact(),"<p style=\"margin:0 0 14px;font-size:16px;line-height:1.5\">"+escape(thanks)+"</p><p style=\"margin:0;font-size:14px;line-height:1.5;color:#6a5f61\">"+help+"</p>"),mail.fileName(),mail.pdf());
    }
    private static String layout(String contact,String body){
        return "<div style=\"margin:0;padding:24px 12px;background:#f6f2ef;font-family:Arial,Helvetica,sans-serif;color:#211a1b\"><div style=\"max-width:520px;margin:0 auto;padding:28px 24px;background:#ffffff;border-radius:14px\">"
            +"<p style=\"margin:0 0 20px;font-size:20px;font-weight:bold;color:#8f1230\">Bro &amp; Bro</p><p style=\"margin:0 0 14px;font-size:16px;line-height:1.5\">Hello "+escape(contact)+",</p>"+body+"</div></div>";
    }
    private static String escape(String value){return org.springframework.web.util.HtmlUtils.htmlEscape(value,"UTF-8");}
    private static String subject(InvitationMail mail){
        return mail.activation()?"Bro & Bro | Activate your location admin account":"Bro & Bro | Food court operator invitation";
    }
    private static String body(InvitationMail mail){
        String action=mail.activation()?"Your operator application has been approved. Set your own password using the secure link below. After activation, use Operator Login to access the standard admin dashboard for your assigned food court.":"You have been invited to complete the operator onboarding application for the food court below. Approval and activation will grant location Admin access only for that food court.";
        return "Hello "+mail.contact()+",\n\n"+action+"\n\nFood court: "+mail.location()+"\n\n"+mail.link()+"\n\nThis private link expires and can only be used for its intended purpose. Do not forward it or share your password. If you were not expecting this email, please disregard it.\n\nBro & Bro";
    }
    static SendEmailRequest request(InvitationMail mail){return request(message(mail));}
    static SendEmailRequest request(Message mail){
        return SendEmailRequest.builder().fromEmailAddress(FROM)
            .destination(d->d.toAddresses(mail.recipient()))
            .content(c->c.simple(m->m.subject(x->x.charset("UTF-8").data(mail.subject()))
                .body(b->{b.text(t->t.charset("UTF-8").data(mail.text()));if(mail.html()!=null)b.html(t->t.charset("UTF-8").data(mail.html()));}))).build();
    }
}
