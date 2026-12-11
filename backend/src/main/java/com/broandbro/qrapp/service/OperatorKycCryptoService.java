package com.broandbro.qrapp.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.ssm.SsmClient;
import software.amazon.awssdk.core.retry.RetryPolicy;

/** The key lives in SecureString, never in source or the application database. */
@Service
public class OperatorKycCryptoService {
    static final String PARAMETER="/broandbro/prod/security/operator-kyc-key-v1";
    private final SecureRandom random=new SecureRandom();
    private final ObjectMapper json=new ObjectMapper();
    private final Environment env;
    public OperatorKycCryptoService(Environment env){this.env=env;}
    public record Details(String pan,String accountHolder,String accountNumber,String ifsc,String bankName){}
    public static final class Unavailable extends RuntimeException {}
    byte[] key(){
        if(!env.matchesProfiles("prod"))throw new Unavailable();
        try(var client=SsmClient.builder().region(Region.AP_SOUTH_1)
                .overrideConfiguration(c->c.apiCallTimeout(Duration.ofSeconds(7)).retryPolicy(RetryPolicy.none())).build()){
            byte[] key=Base64.getDecoder().decode(client.getParameter(r->r.name(PARAMETER).withDecryption(true)).parameter().value());
            if(key.length!=32){Arrays.fill(key,(byte)0);throw new Unavailable();}
            return key;
        }catch(RuntimeException ex){throw new Unavailable();}
    }
    public String seal(long applicationId,Details details){
        byte[] key=key();
        try{
            byte[] nonce=new byte[12];random.nextBytes(nonce);
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,nonce));
            cipher.updateAAD(("operator-kyc-v1:"+applicationId).getBytes(StandardCharsets.UTF_8));
            byte[] ciphertext=cipher.doFinal(json.writeValueAsBytes(details));
            return "v1:"+Base64.getEncoder().encodeToString(nonce)+":"+Base64.getEncoder().encodeToString(ciphertext);
        }catch(Exception ex){throw new Unavailable();}finally{Arrays.fill(key,(byte)0);}
    }
    public Details open(long applicationId,String value){
        byte[] key=key();
        try{
            String[] parts=value.split(":");if(parts.length!=3||!"v1".equals(parts[0]))throw new Unavailable();
            byte[] nonce=Base64.getDecoder().decode(parts[1]);
            if(nonce.length!=12)throw new Unavailable();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,nonce));
            cipher.updateAAD(("operator-kyc-v1:"+applicationId).getBytes(StandardCharsets.UTF_8));
            return json.readValue(cipher.doFinal(Base64.getDecoder().decode(parts[2])),Details.class);
        }catch(Exception ex){throw new Unavailable();}finally{Arrays.fill(key,(byte)0);}
    }
}
