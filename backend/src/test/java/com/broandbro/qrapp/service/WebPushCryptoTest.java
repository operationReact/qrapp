package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Signature;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.util.Arrays;
import org.junit.jupiter.api.Test;

class WebPushCryptoTest {
    private static final String BROWSER = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", SENDER = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";

    /** The worked example in RFC 8291, appendix A. */
    @Test void encryptsLikeTheStandard() throws Exception {
        byte[] sent = WebPushCrypto.encrypt("When I grow up, I want to be a watermelon".getBytes(StandardCharsets.UTF_8), WebPushCrypto.decode(BROWSER), WebPushCrypto.decode("BTBZMqHH6r4Tts7J_aSIgg"),
                WebPushCrypto.publicKey(WebPushCrypto.decode(SENDER)), WebPushCrypto.privateKey(WebPushCrypto.decode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")), WebPushCrypto.decode("DGv6ra1nlYgDCS1FRnbzlw"));
        assertEquals("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN", WebPushCrypto.encode(sent));
    }
    @Test void signsSoThatThePublicKeyConfirmsIt() throws Exception {
        for (int i = 0; i < 50; i++) { // Short numbers must keep their leading zeros.
            var pair = WebPushCrypto.newKeys();
            ECPublicKey open = WebPushCrypto.publicKey(WebPushCrypto.bytes((ECPublicKey) pair.getPublic()));
            ECPrivateKey secret = WebPushCrypto.privateKey(WebPushCrypto.bytes((ECPrivateKey) pair.getPrivate()));
            String[] parts = WebPushCrypto.signature("https://fcm.googleapis.com", "mailto:admin@broandbro.in", 1800000000L, secret).split("\\.");
            assertTrue(new String(WebPushCrypto.decode(parts[1]), StandardCharsets.UTF_8).contains("\"aud\":\"https://fcm.googleapis.com\",\"exp\":1800000000"));
            Signature check = Signature.getInstance("SHA256withECDSAinP1363Format");
            check.initVerify(open);
            check.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
            assertTrue(check.verify(WebPushCrypto.decode(parts[2])));
        }
    }
    @Test void aPointOffTheCurveIsRefused() {
        byte[] point = WebPushCrypto.decode(BROWSER);
        point[64] ^= 1;
        assertThrows(GeneralSecurityException.class, () -> WebPushCrypto.publicKey(point));
        assertThrows(GeneralSecurityException.class, () -> WebPushCrypto.publicKey(Arrays.copyOf(point, 33)));
    }
    @Test void onlyBrowserMakersServersAreCalled() {
        for (String good : new String[] {"https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/Q", "https://wns2-pn1p.notify.windows.com/w/?token=x"}) assertTrue(WebPushService.allowed(good), good);
        for (String bad : new String[] {null, "", "http://fcm.googleapis.com/x", "https://169.254.169.254/latest", "https://localhost/x", "https://fcm.googleapis.com.evil.example/x", "https://evil.example/fcm.googleapis.com", "https://x@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://push.apple.com.evil.example/", "not a url"}) assertFalse(WebPushService.allowed(bad), String.valueOf(bad));
    }
    @Test void rupeesAreGroupedTheIndianWay() {
        for (String[] pair : new String[][] {{"5", "₹5"}, {"999", "₹999"}, {"7800.00", "₹7,800"}, {"150000", "₹1,50,000"}, {"12345678.5", "₹1,23,45,678.50"}})
            assertEquals(pair[1], PartyAlerts.rupees(new java.math.BigDecimal(pair[0])));
    }
}
