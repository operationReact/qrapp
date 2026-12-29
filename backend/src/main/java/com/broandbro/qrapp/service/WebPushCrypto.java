package com.broandbro.qrapp.service;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** The two standards behind a browser alert: message encryption (RFC 8291) and the sender's signature (RFC 8292). */
final class WebPushCrypto {
    private static final Base64.Encoder OUT = Base64.getUrlEncoder().withoutPadding();
    private WebPushCrypto() {}

    static String encode(byte[] bytes) { return OUT.encodeToString(bytes); }
    static byte[] decode(String text) { return Base64.getUrlDecoder().decode(text); }

    static KeyPair newKeys() throws GeneralSecurityException {
        KeyPairGenerator keys = KeyPairGenerator.getInstance("EC");
        keys.initialize(new ECGenParameterSpec("secp256r1"));
        return keys.generateKeyPair();
    }
    /** An uncompressed point: 4, then x and y. */
    static byte[] bytes(ECPublicKey key) {
        byte[] out = new byte[65];
        out[0] = 4;
        System.arraycopy(fixed(key.getW().getAffineX()), 0, out, 1, 32);
        System.arraycopy(fixed(key.getW().getAffineY()), 0, out, 33, 32);
        return out;
    }
    static byte[] bytes(ECPrivateKey key) { return fixed(key.getS()); }
    static ECPublicKey publicKey(byte[] bytes) throws GeneralSecurityException {
        if (bytes.length != 65 || bytes[0] != 4) throw new GeneralSecurityException("not a P-256 point");
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(bytes, 1, 33)), y = new BigInteger(1, Arrays.copyOfRange(bytes, 33, 65));
        ECParameterSpec curve = curve();
        BigInteger p = ((ECFieldFp) curve.getCurve().getField()).getP();
        BigInteger right = x.pow(3).add(curve.getCurve().getA().multiply(x)).add(curve.getCurve().getB()).mod(p);
        if (x.compareTo(p) >= 0 || y.compareTo(p) >= 0 || !y.pow(2).mod(p).equals(right)) throw new GeneralSecurityException("not on the curve");
        return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x, y), curve));
    }
    static ECPrivateKey privateKey(byte[] bytes) throws GeneralSecurityException {
        return (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(new BigInteger(1, bytes), curve()));
    }

    static byte[] encrypt(byte[] message, byte[] browserKey, byte[] browserSecret) throws GeneralSecurityException {
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        KeyPair once = newKeys();
        return encrypt(message, browserKey, browserSecret, (ECPublicKey) once.getPublic(), (ECPrivateKey) once.getPrivate(), salt);
    }
    static byte[] encrypt(byte[] message, byte[] browserKey, byte[] browserSecret, ECPublicKey ours, ECPrivateKey secret, byte[] salt) throws GeneralSecurityException {
        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(secret);
        agreement.doPhase(publicKey(browserKey), true);
        byte[] sender = bytes(ours);
        byte[] input = hmac(hmac(browserSecret, agreement.generateSecret()), join("WebPush: info\0".getBytes(StandardCharsets.US_ASCII), browserKey, sender, new byte[] {1}));
        byte[] prk = hmac(salt, input);
        byte[] key = Arrays.copyOf(hmac(prk, "Content-Encoding: aes128gcm\0\1".getBytes(StandardCharsets.US_ASCII)), 16);
        byte[] nonce = Arrays.copyOf(hmac(prk, "Content-Encoding: nonce\0\1".getBytes(StandardCharsets.US_ASCII)), 12);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
        // One record of up to 4096 bytes, ended by a 2.
        return join(salt, new byte[] {0, 0, 16, 0, 65}, sender, cipher.doFinal(join(message, new byte[] {2})));
    }

    /** Tells the browser maker who is sending. `origin` is theirs; `expires` is in seconds. */
    static String signature(String origin, String contact, long expires, ECPrivateKey key) throws GeneralSecurityException {
        String head = encode("{\"typ\":\"JWT\",\"alg\":\"ES256\"}".getBytes(StandardCharsets.UTF_8));
        String body = encode(("{\"aud\":\"" + origin + "\",\"exp\":" + expires + ",\"sub\":\"" + contact + "\"}").getBytes(StandardCharsets.UTF_8));
        Signature signer = Signature.getInstance("SHA256withECDSAinP1363Format");
        signer.initSign(key);
        signer.update((head + "." + body).getBytes(StandardCharsets.US_ASCII));
        return head + "." + body + "." + encode(signer.sign());
    }

    private static ECParameterSpec curve() throws GeneralSecurityException {
        AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
        parameters.init(new ECGenParameterSpec("secp256r1"));
        return parameters.getParameterSpec(ECParameterSpec.class);
    }
    private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(data);
    }
    private static byte[] fixed(BigInteger number) {
        byte[] raw = number.toByteArray(), out = new byte[32];
        int length = Math.min(32, raw.length);
        System.arraycopy(raw, raw.length - length, out, 32 - length, length);
        return out;
    }
    private static byte[] join(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] part : parts) out.writeBytes(part);
        return out.toByteArray();
    }
}
