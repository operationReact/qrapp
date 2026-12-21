package com.broandbro.qrapp.service.motion;

import com.broandbro.qrapp.cost.ImageSpendContext;
import com.broandbro.qrapp.entity.Category;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.exception.ImageProviderThrottleException;
import com.broandbro.qrapp.exception.OpenAiImageGenerationException;
import com.broandbro.qrapp.prompt.RetailMotionPromptBuilder;
import com.broandbro.qrapp.repository.CategoryRepository;
import com.broandbro.qrapp.repository.LocationProductRepository;
import com.broandbro.qrapp.service.CategoryService;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.ai.ImageGenerationService;
import com.broandbro.qrapp.storage.ImageStorageService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Generates, previews and publishes layered motion artwork for MRP product categories.
 *
 * <p>Flow: one AI image call produces a 2×2 sprite sheet → {@link MotionAtlasProcessor} cuts it into
 * a hero, two companions and individual loose pieces plus a product-derived palette → each layer is
 * stored as a transparent PNG → the manifest is kept as a server-side <em>draft</em> on the category.
 * Publishing copies the draft to the customer-visible manifest, so a client can never publish URLs of
 * its own choosing. Approved artwork is replaced only by an explicit publish.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class RetailMotionArtworkService {

    static final int MANIFEST_VERSION = 1;
    /** One automatic retry when the sprite sheet cannot be cut cleanly (bounded image spend). */
    static final int MAX_ATTEMPTS = 2;
    /**
     * The whole request must finish inside the reverse proxy's 120 s read timeout. One image call
     * takes up to ~45 s; the shared provider pacing can add up to ~20 s before each call.
     */
    static final long REQUEST_BUDGET_MS = 105_000;
    static final long EXPECTED_CALL_MS = 45_000;
    /** Longest wait for the app-wide image pacing slot before giving up with a "try again" message. */
    static final long MAX_PACING_WAIT_SECONDS = 25;

    private final CategoryRepository categoryRepository;
    private final LocationProductRepository locationProductRepository;
    private final LocationAccessService locationAccessService;
    private final ImageGenerationService imageGenerationService;
    private final ImageStorageService imageStorage;
    private final RetailMotionPromptBuilder promptBuilder;
    private final ObjectMapper objectMapper;

    /** Swappable in tests so pacing waits do not actually sleep. */
    java.time.Clock clock = java.time.Clock.systemUTC();
    Sleeper sleeper = millis -> {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new OpenAiImageGenerationException("Motion artwork generation was interrupted");
        }
    };

    interface Sleeper {
        void sleep(long millis);
    }

    public record MotionPreview(Long categoryId, JsonNode draft, JsonNode published, int attempts) {
    }

    /**
     * Generates a new draft. The published artwork is untouched until {@link #publish}.
     * Deliberately not transactional: the AI call takes tens of seconds and must not hold a DB connection.
     */
    public MotionPreview generate(Long locationId, Long categoryId, String creativeDirection, User user) {
        Category category = requireMrpCategory(locationId, categoryId, user);
        List<String> productNames = locationProductRepository.findByLocationIdOrderByProductNameAsc(locationId).stream()
                .filter(assignment -> category.getName().equalsIgnoreCase(Objects.toString(assignment.getCategoryName(), "").trim()))
                .filter(assignment -> !Boolean.FALSE.equals(assignment.getVisible()))
                .map(assignment -> assignment.getProduct() == null ? null : assignment.getProduct().getName())
                .filter(Objects::nonNull)
                .toList();
        String prompt = promptBuilder.build(category.getName(), category.getDescription(), productNames, creativeDirection);

        long startedAt = clock.millis();
        MotionAtlasProcessor.Result result = null;
        String lastProblem = null;
        int attempts = 0;
        while (result == null && attempts < MAX_ATTEMPTS) {
            if (attempts > 0 && clock.millis() - startedAt + EXPECTED_CALL_MS > REQUEST_BUDGET_MS) {
                log.info("[RetailMotion] categoryId={} skipping retry: not enough time left in this request", categoryId);
                break;
            }
            attempts++;
            byte[] atlas = callProvider(locationId, categoryId, prompt, startedAt);
            try {
                result = MotionAtlasProcessor.process(atlas);
            } catch (MotionAtlasProcessor.RejectedAtlasException rejected) {
                lastProblem = rejected.getMessage();
                log.warn("[RetailMotion] categoryId={} attempt={} rejected: {}", categoryId, attempts, lastProblem);
            }
        }
        if (result == null) {
            throw new OpenAiImageGenerationException("The AI artwork could not be separated into clean layers ("
                    + lastProblem + "). Please try again, optionally with a simpler creative direction.");
        }

        String folder = "categories/" + categoryId + "/motion/" + UUID.randomUUID();
        Map<String, Object> manifest = new LinkedHashMap<>();
        manifest.put("version", MANIFEST_VERSION);
        manifest.put("generatedAt", Instant.now().toString());
        manifest.put("palette", result.palette());
        manifest.put("hero", store(result.hero(), folder, "hero"));
        manifest.put("companions", List.of(
                store(result.left(), folder, "companion-1"),
                store(result.right(), folder, "companion-2")));
        List<Map<String, Object>> pieces = new ArrayList<>();
        for (int i = 0; i < result.pieces().size(); i++) {
            pieces.add(store(result.pieces().get(i), folder, "piece-" + (i + 1)));
        }
        manifest.put("pieces", pieces);

        String previousDraft = category.getMotionArtworkDraft();
        category.setMotionArtworkDraft(write(manifest));
        categoryRepository.save(category);
        // The superseded draft was never published, so its layers are unreferenced.
        if (previousDraft != null && !previousDraft.equals(category.getMotionArtwork())) {
            deleteLayers(previousDraft);
        }
        log.info("[RetailMotion] categoryId={} draft ready: {} pieces, accent={}", categoryId, pieces.size(), result.palette().accent());
        return new MotionPreview(categoryId, read(category.getMotionArtworkDraft()), read(category.getMotionArtwork()), attempts);
    }

    /** Publishes the server-side draft to customers. */
    @Transactional
    @CacheEvict(cacheNames = {"categories", "menu", "menuRecommended"}, allEntries = true)
    public Category publish(Long locationId, Long categoryId, User user) {
        Category category = requireMrpCategory(locationId, categoryId, user);
        String draft = category.getMotionArtworkDraft();
        if (draft == null || draft.isBlank()) {
            throw new IllegalArgumentException("Generate a motion preview before publishing");
        }
        String previous = category.getMotionArtwork();
        category.setMotionArtwork(draft);
        category.setMotionArtworkDraft(null);
        Category saved = categoryRepository.save(category);
        if (previous != null && !previous.equals(draft)) deleteLayers(previous);
        return saved;
    }

    /** Removes the published motion artwork (the category falls back to its still image). */
    @Transactional
    @CacheEvict(cacheNames = {"categories", "menu", "menuRecommended"}, allEntries = true)
    public Category remove(Long locationId, Long categoryId, User user) {
        Category category = requireMrpCategory(locationId, categoryId, user);
        String previous = category.getMotionArtwork();
        String draft = category.getMotionArtworkDraft();
        category.setMotionArtwork(null);
        category.setMotionArtworkDraft(null);
        Category saved = categoryRepository.save(category);
        if (previous != null) deleteLayers(previous);
        if (draft != null && !draft.equals(previous)) deleteLayers(draft);
        return saved;
    }

    // ── Internals ────────────────────────────────────────────────────────────

    /**
     * Calls the image provider, waiting for the app-wide pacing slot when another image request
     * (a still image, a menu batch, or our own first attempt) has just used it. Only this server's
     * own pacing is waited out; real provider rate limits and billing problems are surfaced at once.
     */
    private byte[] callProvider(Long locationId, Long categoryId, String prompt, long startedAt) {
        while (true) {
            try {
                return ImageSpendContext.with(locationId, "CATEGORY_MOTION_PREVIEW", categoryId, null,
                        () -> imageGenerationService.generateImageFromPrompt(prompt, RetailMotionPromptBuilder.ATLAS_SIZE));
            } catch (ImageProviderThrottleException busy) {
                long waitMs = Math.max(1, busy.getRetrySeconds()) * 1000L;
                boolean fits = clock.millis() - startedAt + waitMs + EXPECTED_CALL_MS <= REQUEST_BUDGET_MS;
                if (!busy.isLocal() || busy.isOperatorAction() || busy.getRetrySeconds() > MAX_PACING_WAIT_SECONDS || !fits) {
                    throw busy;
                }
                log.info("[RetailMotion] categoryId={} waiting {}s for the shared image pacing slot", categoryId, waitMs / 1000);
                sleeper.sleep(waitMs);
            }
        }
    }

    private Category requireMrpCategory(Long locationId, Long categoryId, User user) {
        locationAccessService.requireLocationAccess(user, locationId);
        Category category = categoryRepository.findByIdAndLocationIdAndIsDeletedFalse(categoryId, locationId)
                .orElseThrow(() -> new IllegalArgumentException("Category not found: " + categoryId));
        if (!CategoryService.MRP_PRODUCT_CATEGORY.equals(category.getCategoryType())) {
            throw new IllegalArgumentException("Motion artwork is only available for product categories");
        }
        return category;
    }

    private Map<String, Object> store(MotionAtlasProcessor.Layer layer, String folder, String name) {
        ImageStorageService.StoredImage stored = imageStorage.uploadImageWithKey(layer.png(), folder, name + ".png", "image/png");
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("url", stored.url());
        entry.put("width", layer.width());
        entry.put("height", layer.height());
        return entry;
    }

    private void deleteLayers(String manifestJson) {
        try {
            JsonNode manifest = objectMapper.readTree(manifestJson);
            List<String> urls = new ArrayList<>();
            collectUrls(manifest.path("hero"), urls);
            manifest.path("companions").forEach(node -> collectUrls(node, urls));
            manifest.path("pieces").forEach(node -> collectUrls(node, urls));
            for (String url : urls) {
                try {
                    imageStorage.deleteImageByUrl(url);
                } catch (RuntimeException e) {
                    log.warn("[RetailMotion] Could not delete superseded layer {}: {}", url, e.getMessage());
                }
            }
        } catch (JsonProcessingException e) {
            log.warn("[RetailMotion] Unreadable manifest, layers left in storage: {}", e.getMessage());
        }
    }

    private static void collectUrls(JsonNode node, List<String> urls) {
        String url = node.path("url").asText(null);
        if (url != null && !url.isBlank()) urls.add(url);
    }

    private String write(Map<String, Object> manifest) {
        try {
            return objectMapper.writeValueAsString(manifest);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not serialise motion artwork", e);
        }
    }

    private JsonNode read(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return objectMapper.readTree(json);
        } catch (JsonProcessingException e) {
            return null;
        }
    }
}
