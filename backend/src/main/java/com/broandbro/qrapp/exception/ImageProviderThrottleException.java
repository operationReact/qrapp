package com.broandbro.qrapp.exception;

import java.time.Instant;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** Distinguishes requests not sent, explicit rate rejection, and operator-action errors. */
public class ImageProviderThrottleException extends OpenAiImageGenerationException {
    private final long retrySeconds;
    private final boolean operatorAction;
    private final boolean local;
    public ImageProviderThrottleException(String message,long retrySeconds,boolean operatorAction,boolean local) {
        super(message); this.retrySeconds=retrySeconds; this.operatorAction=operatorAction; this.local=local;
    }
    public long getRetrySeconds(){return retrySeconds;}
    public boolean isOperatorAction(){return operatorAction;}
    public boolean isLocal(){return local;}
    public static long retrySeconds(String header, Instant now) {
        if(header==null || header.isBlank()) return 0;
        try { return Math.max(0,Long.parseLong(header.trim())); }
        catch(NumberFormatException ignored) {
            try { return Math.max(0, java.time.Duration.between(now,ZonedDateTime.parse(header,DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()).toSeconds()+1); }
            catch(Exception invalid) {return 0;}
        }
    }
    public static boolean requiresOperator(int status,String body){
        String text=body==null?"":body.toLowerCase(Locale.ROOT);
        return status==401 || status==403 || text.contains("insufficient_quota") || text.contains("billing") || text.contains("spend_limit") || text.contains("usage_limit_reached");
    }
}
