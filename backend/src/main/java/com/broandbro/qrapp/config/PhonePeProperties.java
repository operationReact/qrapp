package com.broandbro.qrapp.config;

import lombok.Data;
import lombok.ToString;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/** PhonePe Standard Checkout v2 credentials. PhonePe stays unavailable until id, secret and version are set. */
@Component
@ConfigurationProperties(prefix = "phonepe")
@Data
public class PhonePeProperties {
    private String clientId;
    @ToString.Exclude
    private String clientSecret;
    private String clientVersion;
    /** SANDBOX or PRODUCTION. Sandbox is refused under the prod profile, where test payments would buy real food. */
    private String environment = "PRODUCTION";
    /** Credentials chosen when creating the webhook on the PhonePe dashboard. */
    private String webhookUsername;
    @ToString.Exclude
    private String webhookPassword;
    /** Where customers return after paying when the request carries no allowed Origin. */
    private String returnBaseUrl = "https://broandbro.in";
}
