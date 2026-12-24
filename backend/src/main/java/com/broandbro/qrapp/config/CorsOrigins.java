package com.broandbro.qrapp.config;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

public final class CorsOrigins {

    /** The iPhone app serves its own pages from this address, so its requests carry it as their origin. */
    static final String IPHONE_APP = "capacitor://localhost";

    private static final List<String> SAFE_FALLBACKS = List.of(
            "http://localhost:5173",
            "https://develop.broandbro.in",
            "https://broandbro.in",
            "https://www.broandbro.in"
    );

    private CorsOrigins() {
    }

    /** Website addresses from configuration, plus the iPhone app. */
    public static List<String> resolve(String configuredOrigins) {
        return Stream.concat(websites(configuredOrigins).stream(), Stream.of(IPHONE_APP)).distinct().toList();
    }

    private static List<String> websites(String configuredOrigins) {
        String origins = configuredOrigins == null ? "" : configuredOrigins.trim();
        List<String> originList = Arrays.stream(origins.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty())
                .collect(Collectors.toList());

        if (originList.stream().anyMatch("*"::equals)) {
            return SAFE_FALLBACKS;
        }
        return originList.isEmpty() ? List.of("http://localhost:5173") : originList;
    }
}
