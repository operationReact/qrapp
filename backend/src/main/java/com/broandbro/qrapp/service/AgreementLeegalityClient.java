package com.broandbro.qrapp.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Disabled by default. No automatic retry of a chargeable create request. */
@Service
public class AgreementLeegalityClient {
 private final Environment env;
 private final ObjectMapper json;
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NEVER).build();
 public AgreementLeegalityClient(Environment env,ObjectMapper json){this.env=env;this.json=json;}
 public String mode(){return env.getProperty("app.agreements.leegality.mode","DISABLED").trim().toUpperCase(Locale.ROOT);}
 private String secret(){return env.getProperty("app.agreements.leegality.auth-token","");}
 public boolean enabled(){return Set.of("SANDBOX","PRODUCTION").contains(mode())&&!secret().isBlank()&&( !mode().equals("PRODUCTION")||env.matchesProfiles("prod")&&env.getProperty("app.agreements.leegality.live-enabled",Boolean.class,false));}
 private String base(){
  if(!enabled())throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"agreement_provider_not_configured");
  return mode().equals("SANDBOX")?"https://sandbox.leegality.com/api/v2.1":"https://app1.leegality.com/api/v2.1";
 }
 public static Map<String,Object> payload(String irn,byte[] pdf,String operator,String operatorEmail,String company,String companyEmail,String stampSeries){
  var sign=List.of(Map.of("type","AADHAAR","config",Map.of("authTypes",List.of("OTP"))));
  var invitees=List.of(Map.of("name",operator,"email",operatorEmail,"emailNotification",true,"signatures",sign),
    Map.of("name",company,"email",companyEmail,"emailNotification",true,"signatures",sign));
  var request=new LinkedHashMap<String,Object>();
  request.put("file",Map.of("name",irn+".pdf","file",Base64.getEncoder().encodeToString(pdf)));
  request.put("invitees",invitees);request.put("irn",irn);request.put("expiryDays",7);request.put("requestSignOrder",true);
  request.put("deleteOnComplete",false);request.put("coordinate_picker",true);
  if(stampSeries!=null&&!stampSeries.isBlank())request.put("stampSeries",stampSeries);
  return request;
 }
 public JsonNode create(Map<String,Object> request)throws Exception{
  return exchange(HttpRequest.newBuilder(URI.create(base()+"/sign/request")).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(request))));
 }
 public JsonNode details(String documentId)throws Exception{
  if(documentId==null||!documentId.matches("[A-Za-z0-9_-]{1,160}"))throw new IllegalArgumentException("invalid_provider_document_id");
  return exchange(HttpRequest.newBuilder(URI.create(base()+"/sign/request?documentId="+URLEncoder.encode(documentId,StandardCharsets.UTF_8))).GET());
 }
 private JsonNode exchange(HttpRequest.Builder builder)throws Exception{
  var req=builder.timeout(Duration.ofSeconds(30)).header("X-Auth-Token",secret()).header("Accept","application/json").build();
  var response=http.send(req,HttpResponse.BodyHandlers.ofInputStream());
  try(var body=response.body()){
   if(response.statusCode()<200||response.statusCode()>=300)throw new IOExceptionWithoutDetails();
   byte[] bytes=body.readNBytes(32*1024*1024+1);
   if(bytes.length>32*1024*1024)throw new IOExceptionWithoutDetails();
   return json.readTree(bytes);
  }
 }
 private static final class IOExceptionWithoutDetails extends java.io.IOException { }
}
