package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.repository.LocationRepository;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.Locale;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class LocationCodeService {
    private static final Set<String> FILLER_WORDS = Set.of("THE", "AND", "OF", "AT", "IN");
    private static final Set<String> LEGAL_SUFFIXES = Set.of("LTD", "LIMITED", "LLP", "INC", "CORP", "CORPORATION", "PVT", "PRIVATE");
    private static final Map<String, String> STATE_CODES = Map.ofEntries(
            Map.entry("Andhra Pradesh", "AP"), Map.entry("Arunachal Pradesh", "AR"),
            Map.entry("Assam", "AS"), Map.entry("Bihar", "BR"), Map.entry("Chhattisgarh", "CG"),
            Map.entry("Goa", "GA"), Map.entry("Gujarat", "GJ"), Map.entry("Haryana", "HR"),
            Map.entry("Himachal Pradesh", "HP"), Map.entry("Jharkhand", "JH"), Map.entry("Karnataka", "KA"),
            Map.entry("Kerala", "KL"), Map.entry("Madhya Pradesh", "MP"), Map.entry("Maharashtra", "MH"),
            Map.entry("Manipur", "MN"), Map.entry("Meghalaya", "ML"), Map.entry("Mizoram", "MZ"),
            Map.entry("Nagaland", "NL"), Map.entry("Odisha", "OD"), Map.entry("Punjab", "PB"),
            Map.entry("Rajasthan", "RJ"), Map.entry("Sikkim", "SK"), Map.entry("Tamil Nadu", "TN"),
            Map.entry("Telangana", "TG"), Map.entry("Tripura", "TR"), Map.entry("Uttar Pradesh", "UP"),
            Map.entry("Uttarakhand", "UK"), Map.entry("West Bengal", "WB"),
            Map.entry("Andaman and Nicobar Islands", "AN"), Map.entry("Chandigarh", "CH"),
            Map.entry("Dadra and Nagar Haveli and Daman and Diu", "DH"), Map.entry("Delhi", "DL"),
            Map.entry("Jammu and Kashmir", "JK"), Map.entry("Ladakh", "LA"),
            Map.entry("Lakshadweep", "LD"), Map.entry("Puducherry", "PY")
    );
    private final LocationRepository locationRepository;

    @Transactional
    public Location create(Location location) {
        return create(location, null);
    }

    @Transactional
    public Location create(Location location, String requestedCode) {
        // Legacy client input is ignored. The database sequence owns new identifiers.
        String prefix = prefix(location.getName(), location.getStateUt());
        for (int attempt = 0; attempt < 10; attempt++) {
            long sequence = locationRepository.nextGlobalCodeSequence();
            String code = prefix + "-" + formatSequence(sequence);
            if (locationRepository.existsByCode(code)) continue;
            location.setCode(code);
            location.setCodeSequence(sequence);
            location.setCodeManuallyEdited(false);
            return locationRepository.save(location);
        }
        throw new IllegalStateException("Unable to allocate unique location code. Retry.");
    }

    @Transactional
    public Location update(Location location, String requestedCode) {
        // Existing location codes are stable, including legacy underscore identifiers.
        return locationRepository.save(location);
    }

    public String preview(String locationName, String stateUt) {
        return prefix(locationName, stateUt) + "-001";
    }

    private String prefix(String locationName, String stateUt) {
        String name = abbreviation(locationName);
        return name.substring(0, Math.min(name.length(), 48)) + "-" + stateCode(stateUt);
    }

    private String abbreviation(String value) {
        String normalized = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9]+", " ")
                .trim();
        List<String> words = Stream.of(normalized.split("\\s+"))
                .filter(word -> !word.isBlank() && !FILLER_WORDS.contains(word))
                .filter(word -> !LEGAL_SUFFIXES.contains(word))
                .toList();
        if (words.isEmpty()) {
            return "LOCATION";
        }
        String firstWord = words.get(0);
        return words.size() > 1 && words.get(1).equals(firstWord)
                ? firstWord + firstWord
                : firstWord;
    }

    private String stateCode(String stateUt) {
        String code = STATE_CODES.entrySet().stream()
                .filter(entry -> entry.getKey().equalsIgnoreCase(stateUt == null ? "" : stateUt.trim()))
                .map(Map.Entry::getValue)
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("State/UT is required to generate a location code"));
        return code;
    }

    private String formatSequence(long sequence) {
        return String.format(Locale.ROOT, "%03d", sequence);
    }

}
