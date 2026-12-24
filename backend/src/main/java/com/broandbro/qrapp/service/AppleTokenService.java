package com.broandbro.qrapp.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.interfaces.ECPrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * Apple asks apps to cancel ("revoke") Sign in with Apple when an account is deleted. That needs a
 * refresh token captured at sign-in and a Sign in with Apple private key. Without the key everything
 * here is a no-op, so sign-in and deletion never depend on it.
 */
@Service
@Slf4j
public class AppleTokenService {
    private static final String APPLE = "https://appleid.apple.com";

    public record AppleToken(String clientId, String refreshToken) {}

    private final String teamId;
    private final String keyId;
    private final String redirectUri;
    private final ECPrivateKey privateKey;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public AppleTokenService(@Value("${app.apple.team-id:}") String teamId,
                             @Value("${app.apple.key-id:}") String keyId,
                             @Value("${app.apple.private-key:}") String privateKey,
                             @Value("${app.apple.redirect-uri:}") String redirectUri,
                             JdbcTemplate jdbc) {
        this.teamId = teamId.trim();
        this.keyId = keyId.trim();
        this.redirectUri = redirectUri.trim();
        this.privateKey = parseKey(privateKey);
        this.jdbc = jdbc;
    }

    public boolean enabled() {
        return privateKey != null && !teamId.isEmpty() && !keyId.isEmpty();
    }

    /** Swaps the one-time sign-in code for a refresh token. Empty when not configured or refused. */
    public Optional<AppleToken> exchangeCode(String code, String clientId) {
        if (!enabled() || code == null || code.isBlank() || code.length() > 2048) return Optional.empty();
        try {
            Map<String, String> form = new LinkedHashMap<>();
            form.put("client_id", clientId);
            form.put("client_secret", clientSecret(clientId));
            form.put("code", code);
            form.put("grant_type", "authorization_code");
            if (!redirectUri.isEmpty()) form.put("redirect_uri", redirectUri);
            HttpResponse<String> response = post("/auth/token", form);
            if (response.statusCode() != 200) {
                log.warn("APPLE_CODE_EXCHANGE_FAILED status={}", response.statusCode());
                return Optional.empty();
            }
            String token = json.readTree(response.body()).path("refresh_token").asText("");
            return token.isBlank() ? Optional.empty() : Optional.of(new AppleToken(clientId, token));
        } catch (Exception ex) {
            interrupted(ex);
            log.warn("APPLE_CODE_EXCHANGE_FAILED error={}", ex.getClass().getSimpleName());
            return Optional.empty();
        }
    }

    public void save(Long userId, AppleToken token) {
        jdbc.update("""
                INSERT INTO apple_sign_in_tokens (user_id, client_id, refresh_token, updated_at)
                VALUES (?, ?, ?, NOW())
                ON CONFLICT (user_id) DO UPDATE
                SET client_id = EXCLUDED.client_id, refresh_token = EXCLUDED.refresh_token, updated_at = NOW()
                """, userId, token.clientId(), token.refreshToken());
    }

    /** Removes the stored token and hands it back so it can be revoked once deletion has committed. */
    public Optional<AppleToken> take(Long userId) {
        return jdbc.query("DELETE FROM apple_sign_in_tokens WHERE user_id = ? RETURNING client_id, refresh_token",
                (rs, row) -> new AppleToken(rs.getString(1), rs.getString(2)), userId).stream().findFirst();
    }

    /** Best effort: the account is already gone, so a failure here is logged and never shown. */
    public void revoke(AppleToken token) {
        if (!enabled() || token == null) return;
        try {
            Map<String, String> form = new LinkedHashMap<>();
            form.put("client_id", token.clientId());
            form.put("client_secret", clientSecret(token.clientId()));
            form.put("token", token.refreshToken());
            form.put("token_type_hint", "refresh_token");
            int status = post("/auth/revoke", form).statusCode();
            if (status == 200) log.info("APPLE_TOKEN_REVOKED");
            else log.warn("APPLE_TOKEN_REVOKE_FAILED status={}", status);
        } catch (Exception ex) {
            interrupted(ex);
            log.warn("APPLE_TOKEN_REVOKE_FAILED error={}", ex.getClass().getSimpleName());
        }
    }

    String clientSecret(String clientId) throws Exception {
        Instant now = Instant.now();
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(keyId).build(),
                new JWTClaimsSet.Builder().issuer(teamId).subject(clientId).audience(APPLE)
                        .issueTime(Date.from(now)).expirationTime(Date.from(now.plusSeconds(300))).build());
        jwt.sign(new ECDSASigner(privateKey));
        return jwt.serialize();
    }

    private HttpResponse<String> post(String path, Map<String, String> form) throws Exception {
        String body = form.entrySet().stream()
                .map(e -> e.getKey() + "=" + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
                .collect(Collectors.joining("&"));
        return http.send(HttpRequest.newBuilder(URI.create(APPLE + path)).timeout(Duration.ofSeconds(8))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }

    private static void interrupted(Exception ex) {
        if (ex instanceof InterruptedException) Thread.currentThread().interrupt();
    }

    /** Accepts the .p8 file as downloaded, or only its base64 body. A placeholder value leaves this off. */
    private static ECPrivateKey parseKey(String value) {
        String body = value == null ? "" : value.replace("\\n", "\n")
                .replaceAll("-----[A-Z ]+-----", "").replaceAll("\\s", "");
        if (body.isEmpty()) return null;
        try {
            return (ECPrivateKey) KeyFactory.getInstance("EC")
                    .generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(body)));
        } catch (Exception ex) {
            log.warn("APPLE_PRIVATE_KEY_INVALID: Sign in with Apple cannot be revoked on account deletion");
            return null;
        }
    }
}
