package com.broandbro.qrapp.service.ai.impl;

import com.broandbro.qrapp.config.OpenAiProperties;
import com.broandbro.qrapp.dto.openai.OpenAiImageRequest;
import com.broandbro.qrapp.dto.openai.OpenAiImageResponse;
import com.broandbro.qrapp.exception.OpenAiImageGenerationException;
import com.broandbro.qrapp.exception.ImageProviderThrottleException;
import com.broandbro.qrapp.prompt.FoodImagePromptBuilder;
import com.broandbro.qrapp.service.ai.ImageGenerationService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.retry.annotation.Backoff;
import org.springframework.retry.annotation.Retryable;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.web.reactive.function.BodyInserters;

import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;

/**
 * OpenAI implementation of {@link ImageGenerationService}.
 * <p>
 * Uses WebClient for non-blocking HTTP, Spring Retry with exponential backoff
 * for transient errors, and structured logging for observability.
 */
@Service("openAiImageGenerationService")
@Slf4j
public class OpenAiImageService implements ImageGenerationService {

    private final WebClient webClient;
    private final OpenAiProperties props;
    private final FoodImagePromptBuilder promptBuilder;
    private final com.broandbro.qrapp.cost.ImageSpendLedger spend;
    private volatile Instant nextImageRequest = Instant.EPOCH;
    private final java.util.concurrent.atomic.AtomicBoolean imageRequestInFlight = new java.util.concurrent.atomic.AtomicBoolean();
    private void reserveImageRequest() {
        if(!imageRequestInFlight.compareAndSet(false,true)) throw new ImageProviderThrottleException("Another image request is in progress",20,false,true);
        Instant now=Instant.now();
        if(now.isBefore(nextImageRequest)) {
            imageRequestInFlight.set(false);
            throw new ImageProviderThrottleException("Waiting for shared image API pacing", Math.max(1,Duration.between(now,nextImageRequest).toSeconds()+1),false,true);
        }
        nextImageRequest=now.plusSeconds(com.broandbro.qrapp.service.ai.MenuImageBatchService.MIN_INTERVAL_SECONDS);
    }
    private RuntimeException providerError(int status,String body,String retryAfter,String requestId) {
        var failure=com.broandbro.qrapp.exception.OpenAiProviderFailure.parse(status,body,requestId);
        boolean operator=failure.operatorAction();
        log.warn("[OpenAI] {} model={}",failure.diagnostic(),props.getImageModel());
        if(status==429||operator){
            long seconds=Math.max(operator?60:30,ImageProviderThrottleException.retrySeconds(retryAfter,Instant.now()));
            nextImageRequest=Instant.now().plusSeconds(seconds);
            return new ImageProviderThrottleException(failure.diagnostic(),seconds,operator,false);
        }
        return new OpenAiImageGenerationException(failure.diagnostic());
    }

    public OpenAiImageService(
            @Qualifier("openAiWebClient") WebClient webClient,
            OpenAiProperties props,
            FoodImagePromptBuilder promptBuilder, com.broandbro.qrapp.cost.ImageSpendLedger spend) {
        this.webClient = webClient;
        this.props = props;
        this.promptBuilder = promptBuilder;
        this.spend = spend;
    }

    @Override
    @Retryable(
            retryFor = {OpenAiImageGenerationException.class},
            maxAttempts = 1,
            backoff = @Backoff(delay = 2000, multiplier = 2.0, maxDelay = 30000)
    )
    public byte[] generateFoodImage(String menuItemName, String categoryName, Boolean isVeg,
                                    String description, String additionalPrompt) {

        String prompt = promptBuilder.buildFoodImagePrompt(menuItemName, categoryName, isVeg, description, additionalPrompt);
        return generateImageInternal(prompt, menuItemName, props.getImageSize());
    }

    @Override
    @Retryable(
            retryFor = {OpenAiImageGenerationException.class},
            maxAttempts = 1,
            backoff = @Backoff(delay = 2000, multiplier = 2.0, maxDelay = 30000)
    )
    public byte[] generateImageFromPrompt(String prompt, String size) {
        if (prompt == null || prompt.isBlank()) {
            throw new OpenAiImageGenerationException("Image prompt must not be blank");
        }
        return generateImageInternal(prompt, "custom image", size);
    }

    @Override
    @Retryable(
            retryFor = {OpenAiImageGenerationException.class},
            maxAttempts = 1,
            backoff = @Backoff(delay = 2000, multiplier = 2.0, maxDelay = 30000)
    )
    public byte[] generateImageFromPromptAndReference(String prompt, byte[] referenceBytes,
                                                       String referenceContentType, String size) {
        if (prompt == null || prompt.isBlank()) {
            throw new OpenAiImageGenerationException("Image prompt must not be blank");
        }
        if (referenceBytes == null || referenceBytes.length == 0) {
            throw new OpenAiImageGenerationException("Reference image must not be empty");
        }
        MultipartBodyBuilder multipart = new MultipartBodyBuilder();
        multipart.part("model", props.getImageModel());
        multipart.part("prompt", prompt);
        multipart.part("size", size == null || size.isBlank() ? props.getImageSize() : size);
        if (props.getImageModel() != null && props.getImageModel().startsWith("gpt-image")) {
            multipart.part("quality", props.getImageQuality());
        }
        String filename = "reference." + (referenceContentType != null && referenceContentType.endsWith("webp")
                ? "webp" : referenceContentType != null && referenceContentType.endsWith("jpeg") ? "jpg" : "png");
        multipart.asyncPart("image", reactor.core.publisher.Mono.just(referenceBytes), byte[].class)
                .filename(filename)
                .contentType(org.springframework.http.MediaType.parseMediaType(
                        referenceContentType == null ? "image/png" : referenceContentType));

        reserveImageRequest();
        long event=0; boolean rejected=false;
        String actualSize=size == null || size.isBlank() ? props.getImageSize() : size;
        try {
            event=spend.begin(props.getImageModel(),props.getImageQuality(),actualSize);
            OpenAiImageResponse response = webClient.post()
                    .uri("/images/edits")
                    .body(BodyInserters.fromMultipartData(multipart.build()))
                    .retrieve()
                    .onStatus(status -> status.isError(), clientResponse ->
                            clientResponse.bodyToMono(String.class).defaultIfEmpty("").map(body ->
                                    providerError(clientResponse.statusCode().value(),body,clientResponse.headers().asHttpHeaders().getFirst("Retry-After"),clientResponse.headers().asHttpHeaders().getFirst("x-request-id"))))
                    .bodyToMono(OpenAiImageResponse.class)
                    .block(Duration.ofSeconds(props.getReadTimeoutSeconds()));
            spend.response(event,props.getImageModel(),props.getImageQuality(),actualSize,response);
            return decodeBase64Image(response, "product reference image");
        } catch (OpenAiImageGenerationException e) {
            rejected=e instanceof ImageProviderThrottleException;
            throw e;
        } catch (Exception e) {
            throw new OpenAiImageGenerationException(
                    "Unexpected error calling OpenAI image edits: " + e.getMessage(), e);
        } finally { try { spend.finishUnresolved(event,rejected); } finally { imageRequestInFlight.set(false); } }
    }

    @Override
    public boolean supportsReferenceImages() {
        return true;
    }

    private byte[] generateImageInternal(String prompt, String subject, String size) {
        log.info("[OpenAI] Starting image generation for '{}' (category={}) | model={} | prompt={}",
                subject, "custom", props.getImageModel(), prompt);

        // gpt-image-1 always returns b64_json and does NOT accept response_format.
        // dall-e-2 / dall-e-3 require response_format="b64_json" to get base64 back.
        boolean isGptImage = props.getImageModel() != null && props.getImageModel().startsWith("gpt-image");

        OpenAiImageRequest request = OpenAiImageRequest.builder()
                .model(props.getImageModel())
                .prompt(prompt)
                .n(1)
                .size(size == null || size.isBlank() ? props.getImageSize() : size)
                .quality(isGptImage ? props.getImageQuality() : null) // "low" for gpt-image-1
                .responseFormat(isGptImage ? null : "b64_json")
                .build();

        log.info("[OpenAI] Request → model={} quality={} size={}",
                props.getImageModel(), props.getImageQuality(), request.getSize());

        reserveImageRequest();
        Instant start = Instant.now();
        long event=0; boolean rejected=false;
        try {
            event=spend.begin(props.getImageModel(),props.getImageQuality(),request.getSize());
            OpenAiImageResponse response = webClient
                    .post()
                    .uri("/images/generations")
                    .bodyValue(request)
                    .retrieve()
                    .onStatus(status -> status.isError(), clientResponse ->
                            clientResponse.bodyToMono(String.class).defaultIfEmpty("").map(body ->
                                    providerError(clientResponse.statusCode().value(),body,clientResponse.headers().asHttpHeaders().getFirst("Retry-After"),clientResponse.headers().asHttpHeaders().getFirst("x-request-id"))))
                    .bodyToMono(OpenAiImageResponse.class)
                    .block(Duration.ofSeconds(props.getReadTimeoutSeconds()));

            long latencyMs = Duration.between(start, Instant.now()).toMillis();
            log.info("[OpenAI] Image generated for '{}' in {}ms", subject, latencyMs);

            if (response != null && response.getUsage() != null) {
                OpenAiImageResponse.Usage u = response.getUsage();
                log.info("[OpenAI] Tokens used – total={} (input={} output={}) for '{}'",
                        u.getTotalTokens(), u.getInputTokens(), u.getOutputTokens(), subject);
            }

            spend.response(event,props.getImageModel(),props.getImageQuality(),request.getSize(),response);
            return decodeBase64Image(response, subject);

        } catch (OpenAiImageGenerationException e) {
            rejected=e instanceof ImageProviderThrottleException;
            throw e;
        } catch (WebClientResponseException e) {
            if (e.getStatusCode() == HttpStatus.TOO_MANY_REQUESTS) {
                log.warn("[OpenAI] Rate limit hit for '{}'. Explicit retry required.", subject);
                throw new OpenAiImageGenerationException("OpenAI rate limit exceeded", e);
            }
            log.error("[OpenAI] HTTP error for '{}': {}", subject, e.getMessage());
            throw new OpenAiImageGenerationException("OpenAI HTTP error: " + e.getMessage(), e);
        } catch (Exception e) {
            log.error("[OpenAI] Unexpected error for '{}': {}", subject, e.getMessage(), e);
            throw new OpenAiImageGenerationException("Unexpected error calling OpenAI: " + e.getMessage(), e);
        } finally { try { spend.finishUnresolved(event,rejected); } finally { imageRequestInFlight.set(false); } }
    }

    @Override
    public String getProviderName() {
        return "openai";
    }

    @Override
    public String getModelName() {
        return props.getImageModel();
    }

    private byte[] decodeBase64Image(OpenAiImageResponse response, String menuItemName) {
        if (response == null || response.getData() == null || response.getData().isEmpty()) {
            throw new OpenAiImageGenerationException(
                    "OpenAI returned empty response for '" + menuItemName + "'");
        }

        List<OpenAiImageResponse.ImageData> data = response.getData();
        String b64 = data.get(0).getB64Json();

        if (b64 == null || b64.isBlank()) {
            throw new OpenAiImageGenerationException(
                    "OpenAI returned null/empty b64_json for '" + menuItemName + "'");
        }

        try {
            byte[] imageBytes = Base64.getDecoder().decode(b64);
            log.debug("[OpenAI] Decoded {} KB for '{}'", imageBytes.length / 1024, menuItemName);
            return imageBytes;
        } catch (IllegalArgumentException e) {
            throw new OpenAiImageGenerationException(
                    "Failed to decode base64 image for '" + menuItemName + "'", e);
        }
    }
}
