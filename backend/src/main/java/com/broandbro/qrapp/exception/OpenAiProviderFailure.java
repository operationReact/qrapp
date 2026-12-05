package com.broandbro.qrapp.exception;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Locale;

/** Provider metadata only. Never expose credentials, prompts, raw bodies or image payloads. */
public record OpenAiProviderFailure(int status,String code,String type,String requestId,String explanation,boolean operatorAction) {
 private static final ObjectMapper JSON=new ObjectMapper();
 private static String safe(String value){return value!=null&&value.matches("[A-Za-z0-9_.:-]{1,100}")?value:"unknown";}
 public static OpenAiProviderFailure parse(int status,String body,String requestId){
  String code="unknown",type="unknown",message="";
  try{JsonNode e=JSON.readTree(body).path("error");code=safe(e.path("code").asText("unknown"));type=safe(e.path("type").asText("unknown"));message=e.path("message").asText("").toLowerCase(Locale.ROOT);}catch(Exception ignored){}
  String signal=(code+" "+type+" "+message).toLowerCase(Locale.ROOT);
  boolean verification=signal.contains("verif")&&(signal.contains("organization")||signal.contains("organisation")||signal.contains("org_"));
  boolean billing=signal.contains("insufficient_quota")||signal.contains("billing")||signal.contains("spend_limit")||signal.contains("usage_limit_reached")||signal.contains("credit balance");
  boolean model=signal.contains("model_not_found")||signal.contains("model_not_available")||signal.contains("model_access")||signal.contains("model has been retired")||signal.contains("model has been shut down");
  String explanation=verification?"Organization verification required for the image model":billing?"Provider billing or usage quota rejected the request":status==401?"Provider rejected API credentials":model?"Image model unavailable to this API project":status==403?"Provider denied image model or endpoint access":status==429?"Provider rate limit reached":status==400?"Provider rejected image request parameters":status>=500?"Provider service error":"Provider rejected image request";
  return new OpenAiProviderFailure(status,code,type,safe(requestId),explanation,verification||billing||model||status==401||status==403);
 }
 public String diagnostic(){return "OpenAI HTTP "+status+" · "+explanation+" (code="+code+", type="+type+", request="+requestId+")";}
}
