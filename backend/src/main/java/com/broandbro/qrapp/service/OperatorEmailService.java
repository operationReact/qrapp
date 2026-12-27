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
    /** Partners hear from this address. Replies go to the mailbox somebody reads. */
    private static final String PARTNER_FROM="Bro & Bro <onboarding@broandbro.in>";
    private static final String PARTNER_REPLY_TO="admin@broandbro.in";
    private static final String PICTURES="https://broandbro.in/email/";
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
    public record PartnerMail(String recipient,List<String> cc,String contact,String partner,List<String> locations,String link,String openUntil,boolean reminder){}
    public record SignedAgreementMail(String recipient,List<String> cc,String contact,String partner,String fileName,byte[] pdf,boolean checking){}
    public record ApprovedMail(String recipient,List<String> cc,String contact,List<String> locations,String phone){}
    /** Something in the details needs the partner's attention. Only for the partner, never copied. */
    public record FixMail(String recipient,String contact,String note){}
    record Message(String from,String replyTo,String recipient,List<String> cc,String subject,String text,String html,String fileName,byte[] file){}
    public String send(InvitationMail mail){return deliver(()->message(mail));}
    public String sendPartnerInvitation(PartnerMail mail){return deliver(()->message(mail));}
    public String sendSignedAgreement(SignedAgreementMail mail){
        if(!"resend".equals(provider()))throw new NotConfigured(); // Only this provider is set up for attachments.
        return deliver(()->message(mail));
    }
    public String sendApproved(ApprovedMail mail){return deliver(()->message(mail));}
    public String sendFix(FixMail mail){return deliver(()->message(mail));}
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
        var payload=new java.util.LinkedHashMap<String,Object>(Map.of("from",mail.from(),"to",List.of(mail.recipient()),"subject",mail.subject(),"text",mail.text()));
        if(!mail.cc().isEmpty())payload.put("cc",mail.cc());
        if(mail.replyTo()!=null)payload.put("reply_to",mail.replyTo());
        if(mail.html()!=null)payload.put("html",mail.html());
        if(mail.file()!=null)payload.put("attachments",List.of(Map.of("filename",mail.fileName(),"content",java.util.Base64.getEncoder().encodeToString(mail.file()))));
        return payload;
    }
    private static Message message(InvitationMail mail){return new Message(FROM,null,mail.recipient(),List.of(),subject(mail),body(mail),null,null,null);}
    static Message message(PartnerMail mail){
        String places=and(mail.locations()),first=first(mail.contact());
        String ask="You give the space, and we run the food court at "+places+". Our side is already signed. Please read the agreement, add your company details and sign online.";
        String time="It takes about 5 minutes and is open until "+mail.openUntil()+". Signing needs a code sent to "+first+"'s WhatsApp, so only "+first+" can sign.";
        String text="Hello "+first+",\n\n"+ask+"\n\nOpen your invitation:\n"+mail.link()+"\n\n"+time+"\n\nQuestions? Just reply to this email. If you weren't expecting it, you can ignore it.\n\nBro & Bro";
        String html=partnerLayout("partner-start.png","An office building with a planned food court drawn in gold on the ground floor",mail.partner()+", let's open your food court.",first,
            paragraph(escape(ask).replace(escape(places),"<b>"+escape(places)+"</b>"))+button(mail.link(),"Open your invitation")+small(escape(time))+small("If you weren't expecting this, you can ignore it."));
        String subject=mail.reminder()?first+", your Bro & Bro invitation is waiting":first+", your Bro & Bro invitation is ready";
        return partner(mail.recipient(),mail.cc(),subject,text,html,null,null);
    }
    static Message message(SignedAgreementMail mail){
        String thanks="Thank you for signing. The agreement between "+mail.partner()+" and Bro & Bro is attached, signed by both sides. Please keep it for your records.";
        String next=mail.checking()?"Next, we check your details. We'll email you when you can sign in.":"";
        String first=first(mail.contact());
        return partner(mail.recipient(),mail.cc(),"Your signed Bro & Bro agreement","Hello "+first+",\n\n"+thanks+(next.isEmpty()?"":"\n\n"+next)+"\n\nQuestions? Just reply to this email.\n\nBro & Bro",
            partnerLayout("partner-open.png","An office building with a busy, lit food court on the ground floor","Signed. We're partners.",first,paragraph(escape(thanks))+(next.isEmpty()?"":small(escape(next)))),mail.fileName(),mail.pdf());
    }
    static Message message(ApprovedMail mail){
        String first=first(mail.contact()),link="https://broandbro.in/login";
        String open="Your details are checked and your account is open. Sign in with "+mail.phone()+" and your password to see orders and sales at "+and(mail.locations())+".";
        return partner(mail.recipient(),mail.cc(),"Your partner account is open, "+first,"Hello "+first+",\n\n"+open+"\n\n"+link+"\n\nQuestions? Just reply to this email.\n\nBro & Bro",
            partnerLayout("partner-open.png","An office building with a busy, lit food court on the ground floor","Your partner account is open.",first,paragraph(escape(open))+button(link,"Sign in")),null,null);
    }
    static Message message(FixMail mail){
        String first=first(mail.contact()),ask="We're checking your details and need your help with this:";
        return partner(mail.recipient(),List.of(),"One thing to check, "+first,"Hello "+first+",\n\n"+ask+"\n\n"+mail.note()+"\n\nPlease reply to this email. Never send a PIN, OTP or password.\n\nBro & Bro",
            partnerLayout("partner-start.png","An office building with a planned food court drawn in gold on the ground floor","One thing to check.",first,paragraph(escape(ask))+"<p style=\"margin:0 0 20px;padding:16px 18px;border-radius:14px;background:#fdf3f4;font-size:17px;line-height:1.5\">"+escape(mail.note()).replace("\n","<br>")+"</p>"+small("Please reply to this email. Never send a PIN, OTP or password.")),null,null);
    }
    private static Message partner(String to,List<String> cc,String subject,String text,String html,String fileName,byte[] file){
        return new Message(PARTNER_FROM,PARTNER_REPLY_TO,to,cc,subject.replaceAll("[\\r\\n]"," "),text,html,fileName,file);
    }
    private static String first(String contact){return contact==null||contact.isBlank()?"there":contact.trim().split("\\s+")[0];}
    static String and(List<String> names){
        return names.size()<2?String.join("",names):String.join(", ",names.subList(0,names.size()-1))+" and "+names.get(names.size()-1);
    }
    private static String paragraph(String html){return "<p style=\"margin:0 0 20px;font-size:17px;line-height:1.5\">"+html+"</p>";}
    private static String small(String html){return "<p style=\"margin:0 0 12px;font-size:15px;line-height:1.5;color:#5f5255\">"+html+"</p>";}
    /** A table cell carries the colour, so it is still a button in mail apps that ignore styles on links. */
    private static String button(String link,String words){
        return "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:0 0 20px\"><tr><td align=\"center\" bgcolor=\"#d90f35\" style=\"border-radius:14px\"><a href=\""+escape(link)
            +"\" style=\"display:block;padding:17px 20px;font-size:17px;font-weight:bold;color:#ffffff;text-decoration:none\">"+words+"</a></td></tr></table>";
    }
    /** Mail apps ignore most page styling, so this is a plain table with everything written on each element. */
    private static String partnerLayout(String picture,String description,String title,String first,String body){
        return "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" bgcolor=\"#f1e9ea\" style=\"background:#f1e9ea\"><tr><td align=\"center\" style=\"padding:20px 10px\">"
            +"<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;font-family:'Instrument Sans',Arial,Helvetica,sans-serif;color:#241a1c\">"
            +"<tr><td bgcolor=\"#4d0b1c\" style=\"padding:28px 28px 0;background:#4d0b1c;border-radius:20px 20px 0 0\"><img src=\""+PICTURES+"logo-white.png\" width=\"64\" alt=\"Bro &amp; Bro\" style=\"display:block;border:0;color:#ffffff\">"
            +"<h1 style=\"margin:24px 0 18px;font-size:34px;line-height:1.1;letter-spacing:-1px;font-weight:bold;color:#ffffff\">"+escape(title)+"</h1></td></tr>"
            +"<tr><td bgcolor=\"#4d0b1c\" style=\"background:#4d0b1c;font-size:0;line-height:0\"><img src=\""+PICTURES+picture+"\" width=\"560\" alt=\""+description+"\" style=\"display:block;width:100%;height:auto;border:0;font-size:15px;line-height:1.4;color:#ffffff\"></td></tr>"
            +"<tr><td bgcolor=\"#ffffff\" style=\"padding:28px 28px 24px;background:#ffffff;border-radius:0 0 20px 20px\"><p style=\"margin:0 0 16px;font-size:17px;line-height:1.5\">Hello "+escape(first)+",</p>"+body
            +"<p style=\"margin:22px 0 0;padding-top:18px;border-top:1px solid #ecdfe1;font-size:14px;line-height:1.5;color:#5f5255\">Questions? Just reply to this email.<br>BRO&amp;BRO HOSPITALITY LLP, Hyderabad</p></td></tr></table></td></tr></table>";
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
        return SendEmailRequest.builder().fromEmailAddress(mail.from())
            .replyToAddresses(mail.replyTo()==null?List.of():List.of(mail.replyTo()))
            .destination(d->d.toAddresses(mail.recipient()).ccAddresses(mail.cc()))
            .content(c->c.simple(m->m.subject(x->x.charset("UTF-8").data(mail.subject()))
                .body(b->{b.text(t->t.charset("UTF-8").data(mail.text()));if(mail.html()!=null)b.html(t->t.charset("UTF-8").data(mail.html()));}))).build();
    }
}
