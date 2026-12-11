package com.broandbro.qrapp.service;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;
class OperatorKycCryptoServiceTest {
    @Test void authenticatedCiphertextIsRandomAndBoundToApplication(){
        var crypto=new OperatorKycCryptoService(new MockEnvironment()){
            @Override byte[] key(){return new byte[32];}
        };
        var data=new OperatorKycCryptoService.Details("ABCDE1234F","Fixture","123456789012","ABCD0123456","Fixture Bank");
        String sealed=crypto.seal(42,data);
        assertFalse(sealed.contains(data.accountNumber()));
        assertNotEquals(sealed,crypto.seal(42,data));
        assertEquals(data,crypto.open(42,sealed));
        assertThrows(OperatorKycCryptoService.Unavailable.class,()->crypto.open(43,sealed));
        assertThrows(OperatorKycCryptoService.Unavailable.class,()->crypto.open(42,"invalid"));
    }
    @Test void missingProductionKeyFailsClosed(){
        var crypto=new OperatorKycCryptoService(new MockEnvironment());
        assertThrows(OperatorKycCryptoService.Unavailable.class,()->crypto.seal(42,null));
    }
}
