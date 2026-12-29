package com.broandbro.qrapp.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.GeneralSecurityException;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Alerts that show on a phone or computer even when the app is closed. Each person turns them on for each device. */
@Service
public class WebPushService {
    private static final Logger log = LoggerFactory.getLogger(WebPushService.class);
    private static final int DEVICES = 10;
    /** The browser makers' own servers. The address comes from the browser, so nothing else may be called. */
    private static final List<String> SERVERS = List.of("fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", ".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com");
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();

    public WebPushService(JdbcTemplate db, ObjectMapper json) { this.db = db; this.json = json; }

    /** `path` is a page of this app. A later alert with the same `tag` takes the place of the earlier one. */
    public record Alert(String title, String body, String path, String tag) {}

    public String publicKey() { return keys().get("public_key").toString(); }

    public void subscribe(Long userId, String endpoint, String p256dh, String auth) {
        if (!allowed(endpoint)) throw bad();
        try {
            if (WebPushCrypto.decode(auth).length != 16) throw bad();
            WebPushCrypto.publicKey(WebPushCrypto.decode(p256dh));
        } catch (GeneralSecurityException | IllegalArgumentException | NullPointerException e) { throw bad(); }
        db.update("""
            INSERT INTO web_push_subscription (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
            ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth
            """, userId, endpoint, p256dh, auth);
        db.update("DELETE FROM web_push_subscription WHERE user_id = ? AND id NOT IN (SELECT id FROM web_push_subscription WHERE user_id = ? ORDER BY id DESC LIMIT " + DEVICES + ")", userId, userId);
    }
    public void unsubscribe(Long userId, String endpoint) { db.update("DELETE FROM web_push_subscription WHERE user_id = ? AND endpoint = ?", userId, endpoint); }

    /** Sends to every device of these people and says how many took it. A device that is gone is forgotten. Never throws. */
    public int send(List<Long> users, Alert alert) {
        int reached = 0;
        for (Long user : users) for (var device : db.queryForList("SELECT id, endpoint, p256dh, auth FROM web_push_subscription WHERE user_id = ?", user)) {
            try {
                int status = post(device, json.writeValueAsBytes(Map.of("title", alert.title(), "body", alert.body(), "path", alert.path(), "tag", alert.tag())));
                if (status >= 200 && status < 300) reached++;
                else if (status == 404 || status == 410) db.update("DELETE FROM web_push_subscription WHERE id = ?", device.get("id"));
                else log.warn("Alert to device {} was refused: {}", device.get("id"), status);
            } catch (InterruptedException e) { Thread.currentThread().interrupt(); return reached; }
            catch (Exception e) { log.warn("Alert to device {} failed: {}", device.get("id"), e.getClass().getSimpleName()); }
        }
        return reached;
    }

    private int post(Map<String, Object> device, byte[] message) throws Exception {
        String endpoint = device.get("endpoint").toString();
        if (!allowed(endpoint)) return 410;
        URI address = URI.create(endpoint);
        var keys = keys();
        String signature = WebPushCrypto.signature("https://" + address.getHost(), "mailto:admin@broandbro.in", Instant.now().plus(Duration.ofHours(12)).getEpochSecond(),
                WebPushCrypto.privateKey(WebPushCrypto.decode(keys.get("private_key").toString())));
        byte[] body = WebPushCrypto.encrypt(message, WebPushCrypto.decode(device.get("p256dh").toString()), WebPushCrypto.decode(device.get("auth").toString()));
        var request = HttpRequest.newBuilder(address).timeout(Duration.ofSeconds(10)).header("Content-Encoding", "aes128gcm").header("Content-Type", "application/octet-stream")
                .header("TTL", "86400").header("Urgency", "high").header("Authorization", "vapid t=" + signature + ", k=" + keys.get("public_key"))
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
        return http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    private Map<String, Object> keys() {
        var saved = db.queryForList("SELECT public_key, private_key FROM web_push_key WHERE id = 1");
        if (!saved.isEmpty()) return saved.get(0);
        try {
            var pair = WebPushCrypto.newKeys();
            db.update("INSERT INTO web_push_key (id, public_key, private_key) VALUES (1, ?, ?) ON CONFLICT (id) DO NOTHING",
                    WebPushCrypto.encode(WebPushCrypto.bytes((ECPublicKey) pair.getPublic())), WebPushCrypto.encode(WebPushCrypto.bytes((ECPrivateKey) pair.getPrivate())));
        } catch (GeneralSecurityException e) { throw new IllegalStateException(e); }
        return db.queryForMap("SELECT public_key, private_key FROM web_push_key WHERE id = 1");
    }

    static boolean allowed(String endpoint) {
        if (endpoint == null || endpoint.length() > 1000) return false;
        try {
            URI address = new URI(endpoint);
            String host = address.getHost();
            return "https".equals(address.getScheme()) && host != null && address.getUserInfo() == null && address.getPort() == -1
                    && SERVERS.stream().anyMatch(server -> server.startsWith(".") ? host.endsWith(server) : host.equals(server));
        } catch (java.net.URISyntaxException e) { return false; }
    }
    private static ResponseStatusException bad() { return new ResponseStatusException(HttpStatus.BAD_REQUEST, "This browser's alerts can't be used."); }
}
