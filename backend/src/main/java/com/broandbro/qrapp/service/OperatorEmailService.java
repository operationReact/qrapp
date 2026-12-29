package com.broandbro.qrapp.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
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
    /** To a food court operator. activation: they were approved and choose a password, so nobody is copied. note: what they have to correct. */
    public record InvitationMail(String recipient,String location,String contact,String link,boolean activation,List<String> cc,String business,String openUntil,String note,Look look){}
    public record OperatorSignedMail(String recipient,List<String> cc,String contact,String business,String location,String fileName,byte[] pdf,Look look){}
    public static final class NotConfigured extends RuntimeException {}
    public static final class ProviderRejected extends RuntimeException {}
    /** The partner's own pictures, when they were drawn, and who signs off the email. */
    public record Look(String pictures,String signer,String title){}
    public record PartnerMail(String recipient,List<String> cc,String contact,String partner,List<String> locations,String link,String openUntil,boolean reminder,Look look){}
    public record SignedAgreementMail(String recipient,List<String> cc,String contact,String partner,List<String> locations,String fileName,byte[] pdf,Look look){}
    /** Has no copies on purpose: it carries a password. Without one, the partner already has their own. */
    public record LoginMail(String recipient,String contact,String partner,List<String> locations,String phone,String password,int days,Look look){}
    /** Something in the details needs the partner's attention. Only for the partner, never copied. */
    public record FixMail(String recipient,String contact,String note,Look look){}
    /** For us: a partner wants something changed before signing. Each change is a part of the agreement and what they want. */
    public record SuggestionsMail(String partner,String contact,String partnerEmail,List<String[]> changes){}
    /** Our answer to a partner's suggestions, with a new link to read and sign. */
    public record AnswerMail(String recipient,List<String> cc,String contact,String partner,String link,String openUntil,int agreed,int kept,Look look){}
    /** One dish as the operator wrote it, what we suggest, and why. The two are the same when there is only a note. */
    public record PriceChange(String name,BigDecimal cost,BigDecimal profit,BigDecimal newCost,BigDecimal newProfit,String note){}
    /** For the operator: what to change in the menu they sent. Never carries a selling price or our charges. */
    public record MenuReviewMail(String recipient,String contact,String location,int items,List<PriceChange> changes){}
    record Message(String from,String replyTo,String recipient,List<String> cc,String subject,String text,String html,String fileName,byte[] file){}
    public String send(InvitationMail mail){return deliver(()->message(mail));}
    public String sendOperatorSigned(OperatorSignedMail mail){
        if(!"resend".equals(provider()))throw new NotConfigured(); // Only this provider is set up for attachments.
        return deliver(()->message(mail));
    }
    public String sendPartnerInvitation(PartnerMail mail){return deliver(()->message(mail));}
    public String sendSignedAgreement(SignedAgreementMail mail){
        if(!"resend".equals(provider()))throw new NotConfigured(); // Only this provider is set up for attachments.
        return deliver(()->message(mail));
    }
    public String sendLogin(LoginMail mail){return deliver(()->message(mail));}
    public String sendFix(FixMail mail){return deliver(()->message(mail));}
    public String sendSuggestions(SuggestionsMail mail){return deliver(()->message(mail));}
    public String sendAnswer(AnswerMail mail){return deliver(()->message(mail));}
    public String sendMenuReview(MenuReviewMail mail){return deliver(()->message(mail));}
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
    static Map<String,Object> resendPayload(Message mail){
        var payload=new java.util.LinkedHashMap<String,Object>(Map.of("from",mail.from(),"to",List.of(mail.recipient()),"subject",mail.subject(),"text",mail.text()));
        if(!mail.cc().isEmpty())payload.put("cc",mail.cc());
        if(mail.replyTo()!=null)payload.put("reply_to",mail.replyTo());
        if(mail.html()!=null)payload.put("html",mail.html());
        if(mail.file()!=null)payload.put("attachments",List.of(Map.of("filename",mail.fileName(),"content",java.util.Base64.getEncoder().encodeToString(mail.file()))));
        return payload;
    }
    private static final String FOOD_COURT="A food court run together with Bro & Bro";
    static Message message(InvitationMail mail){
        String first=first(mail.contact()),place=mail.location(),dear="Dear "+first+",\n\n",end="\n\n"+signOff(mail.look(),"\n")+"\n\nQuestions? Just reply to this email.";
        if(mail.activation()){
            String good="Your details are checked and everything is ready. Choose a password to open your account for "+place+".";
            String then="Sign in with this WhatsApp number and your new password to see orders, your menu and your payments.",time="This link is only for you and works until "+mail.openUntil()+". Please don't forward it.";
            return partner(mail.recipient(),List.of(),"You're approved, "+first+". Set your password",dear+good+"\n\nSet your password:\n"+mail.link()+"\n\n"+then+"\n"+time+end,
                layout(PICTURES+"operator-open.png",FOOD_COURT+", open","You're approved, "+first+".",section("#ffffff",paragraph("Dear "+escape(first)+",")+paragraph(bold(good,place))+button(mail.link(),"Set your password")+paragraph(escape(then))+small(bold(time,mail.openUntil()))+signature(mail.look())),"Only you received this email. We never ask for your password."),null,null);
        }
        if(mail.note()!=null){
            String ask="We checked your details and one thing needs correcting:",then="Correct it and sign the agreement once more. Everything else you gave us is still filled in. The link is open until "+mail.openUntil()+".";
            return partner(mail.recipient(),mail.cc(),"One thing to correct, "+first,dear+ask+"\n\n"+mail.note()+"\n\nCorrect it here:\n"+mail.link()+"\n\n"+then+end,
                layout(PICTURES+"operator-start.png",FOOD_COURT,"One thing to correct.",section("#ffffff",paragraph("Dear "+escape(first)+",")+paragraph(ask)+"<p style=\"margin:0 0 20px;padding:16px 18px;border-radius:14px;background:#fdf3f4;font-size:17px;line-height:1.5\">"+escape(mail.note()).replace("\n","<br>")+"</p>"+button(mail.link(),"Correct it")+small(bold(then,mail.openUntil()))+signature(mail.look())),"Only you can sign. We'll send a code to your WhatsApp to confirm it's you."),null,null);
        }
        String ask="We'd love "+mail.business()+" to run the food court at "+place+" with Bro & Bro.",you="You make and serve the food. We bring the app, look after customer payments and pay you.";
        String time="Read the agreement, add your business and bank details, and sign online. It takes about 10 minutes, and we've already signed our side. The link is open until "+mail.openUntil()+".";
        String only="Only you can sign. We'll send a code to your WhatsApp to confirm it's you.";
        String[][] paid={{"You tell us two things","What an item costs you to make, and the profit you expect on it."},{"We set the selling price","Our fees, GST and payment charges are covered in it. You don't work them out or pay them."},
            {"You get your cost plus your profit","An item costs you \u20B920 to make and you expect 100% profit. We aim to credit \u20B940 to your account each time it sells."}};
        var list=new StringBuilder();
        for(String[] point:paid)list.append("\n- ").append(point[0]).append(": ").append(point[1]);
        return partner(mail.recipient(),mail.cc(),first+", run the food court at "+place+" with us",dear+ask+"\n\n"+you+"\n\nHow you're paid"+list+"\n\nSee the agreement:\n"+mail.link()+"\n\n"+time+"\n"+only+end+" If you weren't expecting it, you can ignore it.",
            layout(PICTURES+"operator-start.png",FOOD_COURT,"Let's run this food court together.",section("#ffffff",paragraph("Dear "+escape(first)+",")+paragraph(bold(ask,place))+paragraph(you))+points("How you're paid",paid)
                +section("#ffffff",button(mail.link(),"See the agreement")+small(bold(time,mail.openUntil()))+signature(mail.look())),only+" If you weren't expecting this, you can ignore it."),null,null);
    }
    static Message message(OperatorSignedMail mail){
        String first=first(mail.contact()),thanks="Thank you for signing. We're glad to have "+mail.business()+" with us at "+mail.location()+".",attached="Your signed agreement is attached.";
        String[][] steps={{"Agreement signed","Done by both of us"},{"We check your details","Your business papers and bank account"},{"You set your password","We'll email you a link"},{"You tell us your menu","For each item, its making cost and the profit you expect"}};
        var list=new StringBuilder();
        for(int i=0;i<steps.length;i++)list.append("\n").append(i+1).append(". ").append(steps[i][0]).append(": ").append(steps[i][1]);
        String end="You don't need to do anything now.";
        return partner(mail.recipient(),mail.cc(),"Your signed agreement with Bro & Bro","Dear "+first+",\n\n"+thanks+"\n\n"+attached+"\n\nWhat happens next"+list+"\n\n"+end+"\n\n"+signOff(mail.look(),"\n")+"\n\nQuestions? Just reply to this email.",
            layout(PICTURES+"operator-open.png",FOOD_COURT,"It's signed, "+first+".",section("#ffffff",paragraph("Dear "+escape(first)+",")+paragraph(bold(thanks,mail.location()))+paragraph(attached)+heading("What happens next")+steps(steps,1)+paragraph(end)+signature(mail.look())),"You're getting this because "+mail.business()+" is a Bro & Bro food court operator."),mail.fileName(),mail.pdf());
    }
    private static final String BUILDINGS="The Bro & Bro building and your building, joined by a new food court";
    static Message message(PartnerMail mail){
        String places=and(mail.locations()),first=first(mail.contact()),name=mail.partner();
        String ask="It's our pleasure to invite "+name+" to partner with Bro & Bro. Together, we'll open a food court at "+places+" that your people look forward to every working day.";
        String give="You give the space. We take care of everything else.";
        String more="We see this as a long partnership. Once the food court is running, we'd love to plan what we can do next with "+name+".";
        String time="Read the agreement, check your company details and sign online. It takes about 5 minutes, and we've already signed our side. The link is open until "+mail.openUntil()+".";
        String only="Only you can sign. We'll send a code to your WhatsApp to confirm it's you.";
        String[][] gets={{"Fresh food, every working day","Good choices for your whole team, in your own building."},{"Easy ordering","Your people order and pay on their phones, then collect."},{"One team that looks after it all","We manage the food, staff, cleaning and upkeep. You talk to one team."}};
        var list=new StringBuilder();
        for(String[] get:gets)list.append("\n- ").append(get[0]).append(": ").append(get[1]);
        String text="Dear "+first+",\n\n"+(mail.reminder()?"A gentle reminder that your invitation is waiting for you.\n\n":"")+ask+"\n\n"+give+"\n\nWhat "+name+" gets"+list+"\n\n"+more+"\n\nAccept our invitation:\n"+mail.link()+"\n\n"+time+"\n"+only+"\n\nWe can't wait to get started.\n\n"+signOff(mail.look(),"\n")+"\n\nQuestions? Just reply to this email. If you weren't expecting it, you can ignore it.";
        String body=section("#ffffff",paragraph("Dear "+escape(first)+",")+(mail.reminder()?paragraph("A gentle reminder that your invitation is waiting for you."):"")+paragraph(bold(ask,places))+paragraph(give))
            +gets(name,gets)
            +section("#ffffff",heading("And this is just the beginning")+paragraph(escape(more))+button(mail.link(),"Accept our invitation")+small(bold(time,mail.openUntil()))+paragraph("We can't wait to get started.")+signature(mail.look()));
        String subject=mail.reminder()?first+", your invitation from Bro & Bro is waiting":first+", we're excited to partner with "+name;
        return partner(mail.recipient(),mail.cc(),subject,text,layout(picture(mail.look(),"invite","partner-start"),BUILDINGS,"We're excited to welcome "+name+" as our partner.",body,only+" If you weren't expecting this, you can ignore it."),null,null);
    }
    static Message message(SignedAgreementMail mail){
        String first=first(mail.contact()),places=and(mail.locations()),name=mail.partner();
        String thanks="Thank you for choosing to partner with us. We're proud to have "+name+" with us, and work on your food court at "+places+" starts now.",attached="Your signed agreement is attached.";
        String end="You don't need to do anything now. You'll receive your login details soon, once the food court is open.";
        String[][] steps={{"Agreement signed","Done by both of us"},{"We prepare your food court","Counters, food, staff and ordering"},{"Your food court opens","We'll tell you the date"},{"Your login arrives","By email, on opening"}};
        var list=new StringBuilder();
        for(int i=0;i<steps.length;i++)list.append("\n").append(i+1).append(". ").append(steps[i][0]).append(": ").append(steps[i][1]);
        String text="Dear "+first+",\n\n"+thanks+"\n\n"+attached+"\n\nWhat happens next"+list+"\n\n"+end+"\n\n"+signOff(mail.look(),"\n")+"\n\nQuestions? Just reply to this email.";
        String body=section("#ffffff",paragraph("Dear "+escape(first)+",")+paragraph(bold(thanks,places))+paragraph(attached)+heading("What happens next")+steps(steps,1)+paragraph(escape(end))+signature(mail.look()));
        return partner(mail.recipient(),mail.cc(),name+" and Bro & Bro are now partners",text,layout(picture(mail.look(),"soon","partner-open"),BUILDINGS+", opening soon","It's official. We're partners.",body,"You're getting this because "+name+" is a Bro & Bro partner."),mail.fileName(),mail.pdf());
    }
    static Message message(LoginMail mail){
        String first=first(mail.contact()),places=and(mail.locations()),link="https://broandbro.in/login?portal=partner";
        String day="The day is here. Your food court at "+places+" is now serving your people. "+(mail.password()==null?"Sign in with "+mail.phone()+" and your password to follow how it's doing.":"This is your login to follow how it's doing.");
        String own=mail.password()==null?"":"You'll choose your own password the first time. This one works only until then, for up to "+mail.days()+" days. Please don't forward this email.";
        String thanks="Thank you for building this with us. There's much more to come.";
        String text="Dear "+first+",\n\n"+day+(mail.password()==null?"":"\n\nMobile number: "+mail.phone()+"\nFirst password: "+mail.password())+"\n\nSign in:\n"+link+(own.isEmpty()?"":"\n\n"+own)+"\n\n"+thanks+"\n\n"+signOff(mail.look(),"\n")+"\n\nQuestions? Just reply to this email.";
        String box=mail.password()==null?"":"<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:0 0 20px\"><tr><td bgcolor=\"#fff9ec\" style=\"padding:6px 20px;border:2px solid #c9973a;border-radius:18px;background:#fff9ec\">"
            +credential("Sign in with your mobile number",mail.phone(),true)+credential("First password",mail.password(),false)+"</td></tr></table>";
        String body=section("#ffffff",paragraph("Dear "+escape(first)+",")+paragraph(bold(day,places))+box+button(link,"Sign in")+(own.isEmpty()?"":small(escape(own)))+paragraph(thanks)+signature(mail.look()));
        return partner(mail.recipient(),List.of(),mail.password()==null?"Your food court is open, "+first:"Your food court is open. Here's your login",text,
            layout(picture(mail.look(),"open","partner-open"),BUILDINGS+", now open and full of people","Your food court is open, "+first+".",body,"Only you received this email. We never ask for your password."),null,null);
    }
    static Message message(FixMail mail){
        String first=first(mail.contact()),ask="We're checking your details and need your help with this:";
        String body=section("#ffffff",paragraph("Dear "+escape(first)+",")+paragraph(escape(ask))+"<p style=\"margin:0 0 20px;padding:16px 18px;border-radius:14px;background:#fdf3f4;font-size:17px;line-height:1.5\">"+escape(mail.note()).replace("\n","<br>")+"</p>"+paragraph("Please reply to this email. Never send a PIN, OTP or password."));
        return partner(mail.recipient(),List.of(),"One thing to check, "+first,"Dear "+first+",\n\n"+ask+"\n\n"+mail.note()+"\n\nPlease reply to this email. Never send a PIN, OTP or password.\n\nBro & Bro",
            layout(picture(mail.look(),"soon","partner-start"),BUILDINGS,"One thing to check.",body,"Only you received this email."),null,null);
    }
    static Message message(SuggestionsMail mail){
        int count=mail.changes().size();
        String changes=count==1?"a change":count+" changes";
        var list=new StringBuilder();
        for(String[] change:mail.changes())list.append("\n\n").append(change[0]).append("\n").append(change[1]);
        String text=mail.contact()+" from "+mail.partner()+" suggested "+changes+" to the agreement. They can sign after you reply."+list+"\n\nReply here:\nhttps://broandbro.in/admin/partners";
        return new Message(FROM,mail.partnerEmail(),PARTNER_REPLY_TO,List.of(),(mail.partner()+" suggested "+changes+" to the agreement").replaceAll("[\\r\\n]"," "),text,null,null,null);
    }
    static Message message(AnswerMail mail){
        String first=first(mail.contact()),name=mail.partner();
        String thanks="Thank you for reading the agreement so carefully. We've replied to "+(mail.agreed()+mail.kept()==1?"your suggestion":"each of your suggestions")+".";
        String result=mail.kept()==0?"We agreed, and the agreement now says so.":mail.agreed()==0?"We've kept the wording as it was, and explained why.":"We agreed to "+mail.agreed()+" and explained why we kept the rest as it was.";
        String time="Read our reply, then sign when you're happy with it. The link is open until "+mail.openUntil()+".";
        String text="Dear "+first+",\n\n"+thanks+"\n\n"+result+(mail.agreed()>0?" We've signed the new wording.":"")+"\n\nSee our reply:\n"+mail.link()+"\n\n"+time+"\n\n"+signOff(mail.look(),"\n")+"\n\nQuestions? Just reply to this email.";
        String body=section("#ffffff",paragraph("Dear "+escape(first)+",")+paragraph(escape(thanks))+paragraph(escape(result+(mail.agreed()>0?" We've signed the new wording.":"")))+button(mail.link(),"See our reply")+small(bold(time,mail.openUntil()))+signature(mail.look()));
        return partner(mail.recipient(),mail.cc(),"Our reply to your suggestions, "+first,text,layout(picture(mail.look(),"invite","partner-start"),BUILDINGS,"We've replied to your suggestions.",body,"Only you can sign. We'll send a code to your WhatsApp to confirm it's you."),null,null);
    }
    static Message message(MenuReviewMail mail){
        String first=first(mail.contact()),place=mail.location();
        int count=mail.changes().size(),fine=mail.items()-count;
        String some=count==1?"1 item":count+" items";
        String thanks="Thank you for sending your menu for "+place+". We've checked it, and we suggest a change to "+some+".";
        String rest=fine==0?"":fine==1?"The other item is fine as it is.":"The other "+fine+" items are fine as they are.";
        String agree="If you agree, reply to this email and we'll put them on the menu. If you'd like different numbers, change them in your Excel sheet and upload it again.";
        var list=new StringBuilder();
        var cards=new StringBuilder();
        for(PriceChange c:mail.changes()){
            boolean same=c.cost().compareTo(c.newCost())==0&&c.profit().compareTo(c.newProfit())==0;
            list.append("\n\n").append(c.name()).append("\nYou sent: ").append(numbers(c.cost(),c.profit()));
            if(!same)list.append("\nWe suggest: ").append(numbers(c.newCost(),c.newProfit()));
            if(c.note()!=null)list.append("\nWhy: ").append(c.note());
            cards.append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:0 0 14px\"><tr><td bgcolor=\"#faf5f1\" style=\"padding:16px 18px;border-radius:14px;background:#faf5f1;font-size:15px;line-height:1.5;color:#5f5255\"><b style=\"font-size:18px;line-height:1.35;color:#241a1c\">").append(escape(c.name())).append("</b><br>You sent: ").append(escape(numbers(c.cost(),c.profit())));
            if(!same)cards.append("<br><b style=\"color:#0f6b50\">We suggest: ").append(escape(numbers(c.newCost(),c.newProfit()))).append("</b>");
            if(c.note()!=null)cards.append("<br><span style=\"color:#241a1c\">").append(escape(c.note()).replace("\n","<br>")).append("</span>");
            cards.append("</td></tr></table>");
        }
        String text="Hello "+first+",\n\n"+thanks+(rest.isEmpty()?"":" "+rest)+list+"\n\n"+agree+"\n\nWarm regards,\nBro & Bro";
        String body=section("#ffffff",paragraph("Hello "+escape(first)+",")+paragraph(bold(thanks,place)+(rest.isEmpty()?"":" "+rest))+cards+paragraph(escape(agree))+signature(null));
        return new Message(FROM,PARTNER_REPLY_TO,mail.recipient(),List.of(),("Your "+place+" menu: "+some+" to check").replaceAll("[\\r\\n]"," "),text,
            layout(null,"","Your menu, checked.",body,"You're receiving this because a menu was sent to us for "+place+"."),null,null);
    }
    /** "Cost ₹50, profit 40% (₹20)" */
    private static String numbers(BigDecimal cost,BigDecimal profit){
        return "Cost ₹"+plain(cost)+", profit "+plain(profit)+"% (₹"+plain(cost.multiply(profit).divide(BigDecimal.valueOf(100),2,RoundingMode.HALF_UP))+")";
    }
    private static String plain(BigDecimal number){
        BigDecimal tidy=number.stripTrailingZeros();
        return tidy.scale()<=0?tidy.toPlainString():number.setScale(2,RoundingMode.HALF_UP).toPlainString();
    }
    private static Message partner(String to,List<String> cc,String subject,String text,String html,String fileName,byte[] file){
        return new Message(PARTNER_FROM,PARTNER_REPLY_TO,to,cc,subject.replaceAll("[\\r\\n]"," "),text,html,fileName,file);
    }
    private static String first(String contact){return contact==null||contact.isBlank()?"there":contact.trim().split("\\s+")[0];}
    static String and(List<String> names){
        return names.size()<2?String.join("",names):String.join(", ",names.subList(0,names.size()-1))+" and "+names.get(names.size()-1);
    }
    private static String paragraph(String html){return "<p style=\"margin:0 0 18px;font-size:17px;line-height:1.5;color:#241a1c\">"+html+"</p>";}
    private static String small(String html){return "<p style=\"margin:0 0 18px;font-size:15px;line-height:1.5;color:#5f5255\">"+html+"</p>";}
    private static String heading(String words){return "<h2 style=\"margin:4px 0 14px;font-size:24px;line-height:1.2;letter-spacing:-.5px;font-weight:bold;color:#241a1c\">"+words+"</h2>";}
    /** Escapes the sentence and makes one part of it bold. */
    private static String bold(String sentence,String part){return escape(sentence).replace(escape(part),"<b>"+escape(part)+"</b>");}
    private static String signOff(Look look,String line){return "Warm regards,"+line+(look==null||look.signer()==null?"Bro & Bro":look.signer()+line+(look.title()==null?"":look.title()+", ")+"Bro & Bro");}
    private static String signature(Look look){
        return paragraph(look==null||look.signer()==null?"Warm regards,<br><b>Bro &amp; Bro</b>":"Warm regards,<br><b>"+escape(look.signer())+"</b><br>"+(look.title()==null?"":escape(look.title())+", ")+"Bro &amp; Bro");
    }
    private static String picture(Look look,String own,String usual){return look==null||look.pictures()==null?PICTURES+usual+".png":look.pictures()+own+".gif";}
    private static String section(String colour,String html){return "<tr><td bgcolor=\""+colour+"\" style=\"padding:30px 28px 14px;background:"+colour+"\">"+html+"</td></tr>";}
    /** Short promises, two in a row where there's room and stacked on a phone. An odd last one takes the whole row. */
    private static String gets(String name,String[][] gets){return points("What "+name+" gets",gets);}
    private static String points(String title,String[][] gets){
        var cells=new StringBuilder();
        for(String[] get:gets)cells.append("<div style=\"display:inline-block;width:100%;max-width:").append(get==gets[gets.length-1]&&gets.length%2==1?"100%":"290px").append(";min-width:176px;vertical-align:top;box-sizing:border-box;padding:0 8px 18px\"><div style=\"border-top:2px solid #f0c97a;padding-top:12px;font-size:15px;line-height:1.5;color:#ffffff\"><b style=\"font-size:17px;line-height:1.35\">")
            .append(get[0]).append("</b><br>").append(get[1]).append("</div></div>");
        return "<tr><td bgcolor=\"#0f3b30\" style=\"padding:28px 20px 12px;background:#0f3b30;font-size:0\"><h2 style=\"margin:0 8px 18px;font-size:24px;line-height:1.2;letter-spacing:-.5px;font-weight:bold;color:#f0c97a\">"+escape(title)+"</h2>"+cells+"</td></tr>";
    }
    private static String steps(String[][] steps,int now){
        var rows=new StringBuilder("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:0 0 20px\">");
        for(int i=0;i<steps.length;i++){
            String colour=i<now?"#0f6b50":i==now?"#c9973a":"#b9adb0";
            rows.append("<tr><td valign=\"top\" width=\"40\" style=\"padding:0 0 14px\"><div style=\"width:26px;height:26px;border-radius:13px;background:").append(colour).append(";color:#ffffff;font-size:14px;line-height:26px;text-align:center;font-weight:bold\">").append(i<now?"&#10003;":String.valueOf(i+1))
                .append("</div></td><td style=\"padding:1px 0 14px;font-size:16px;line-height:1.45;color:#241a1c\"><b>").append(escape(steps[i][0])).append("</b><br><span style=\"color:#5f5255\">").append(escape(steps[i][1])).append("</span></td></tr>");
        }
        return rows.append("</table>").toString();
    }
    private static String credential(String label,String value,boolean line){
        return "<p style=\"margin:0;padding:12px 0;font-size:14px;line-height:1.5;color:#5f5255"+(line?";border-bottom:1px solid #c9973a":"")+"\">"+label+"<br><b style=\"font-size:21px;line-height:1.35;color:#241a1c;letter-spacing:.5px\">"+escape(value)+"</b></p>";
    }
    /** A table cell carries the colour, so it is still a button in mail apps that ignore styles on links. */
    private static String button(String link,String words){
        return "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:0 0 20px\"><tr><td align=\"center\" bgcolor=\"#d90f35\" style=\"border-radius:16px\"><a href=\""+escape(link)
            +"\" style=\"display:block;padding:17px 20px;font-size:17px;font-weight:bold;color:#ffffff;text-decoration:none\">"+words+"</a></td></tr></table>";
    }
    /** Mail apps ignore most page styling, so this is a plain table with everything written on each element. */
    private static String layout(String picture,String description,String title,String rows,String foot){
        return "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" bgcolor=\"#f1e9ea\" style=\"background:#f1e9ea\"><tr><td align=\"center\" style=\"padding:16px 8px\">"
            +"<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:640px;font-family:'Instrument Sans',Arial,Helvetica,sans-serif;color:#241a1c\">"
            +(picture==null?"":"<tr><td bgcolor=\"#4d0b1c\" style=\"background:#4d0b1c;border-radius:20px 20px 0 0;font-size:0;line-height:0\"><img src=\""+escape(picture)+"\" width=\"640\" alt=\""+escape(description)+"\" style=\"display:block;width:100%;height:auto;border:0;border-radius:20px 20px 0 0;font-size:15px;line-height:1.4;color:#ffffff\"></td></tr>")
            +"<tr><td bgcolor=\"#4d0b1c\" style=\"padding:24px 28px 32px;background:#4d0b1c"+(picture==null?";border-radius:20px 20px 0 0":"")+"\"><h1 style=\"margin:0;font-size:34px;line-height:1.1;letter-spacing:-1px;font-weight:bold;color:#ffffff\">"+escape(title)+"</h1></td></tr>"
            +rows
            +"<tr><td bgcolor=\"#4d0b1c\" style=\"padding:22px 28px 26px;background:#4d0b1c;border-top:5px solid #f0c97a;border-radius:0 0 20px 20px;font-size:14px;line-height:1.55;color:#f6dde2\">"+escape(foot)+"<br><br>BRO&amp;BRO HOSPITALITY LLP, Hyderabad<br>Questions? Just reply to this email.</td></tr></table></td></tr></table>";
    }
    private static String escape(String value){return org.springframework.web.util.HtmlUtils.htmlEscape(value,"UTF-8");}
    static SendEmailRequest request(Message mail){
        return SendEmailRequest.builder().fromEmailAddress(mail.from())
            .replyToAddresses(mail.replyTo()==null?List.of():List.of(mail.replyTo()))
            .destination(d->d.toAddresses(mail.recipient()).ccAddresses(mail.cc()))
            .content(c->c.simple(m->m.subject(x->x.charset("UTF-8").data(mail.subject()))
                .body(b->{b.text(t->t.charset("UTF-8").data(mail.text()));if(mail.html()!=null)b.html(t->t.charset("UTF-8").data(mail.html()));}))).build();
    }
}
