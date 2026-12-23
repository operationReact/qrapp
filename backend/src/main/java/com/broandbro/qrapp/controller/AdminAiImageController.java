package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.dto.openai.ApplyGeneratedImageRequest;
import com.broandbro.qrapp.dto.openai.GenerateImageOptionsRequest;
import com.broandbro.qrapp.dto.openai.ImageGenerationOptionsResponse;
import com.broandbro.qrapp.dto.openai.ImageGenerationStatusResponse;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.exception.MenuItemNotFoundException;
import com.broandbro.qrapp.prompt.FoodImagePromptBuilder;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.service.ai.MenuItemImageGenerationService;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.entity.User;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.data.domain.PageRequest;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Admin-only endpoints for AI image generation management.
 *
 * <p>All endpoints require ROLE_ADMIN (enforced at URL level in SecurityConfig
 * and additionally at method level with {@code @PreAuthorize}).
 */
@RestController
@RequestMapping("/admin/menu-items")
@RequiredArgsConstructor
@Slf4j
@Tag(name = "Admin – AI Image Generation", description = "Manage AI-generated food images for menu items")
public class AdminAiImageController {

    private final MenuItemImageGenerationService imageGenerationService;
    private final MenuRepository menuRepository;
    private final FoodImagePromptBuilder promptBuilder;
    private final LocationAccessService locationAccessService;
    private final UserService userService;
    private final com.broandbro.qrapp.service.ai.MenuImageBatchService imageBatches;

    // Controller-local handlers take precedence over broad inventory advice.
    @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
    public ResponseEntity<Map<String,String>> imageRequestRejected(org.springframework.web.server.ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message",ex.getReason()==null?"Request rejected":ex.getReason()));
    }

    @ExceptionHandler(com.broandbro.qrapp.exception.ImageProviderThrottleException.class)
    public ResponseEntity<Map<String,String>> imageProviderThrottle(com.broandbro.qrapp.exception.ImageProviderThrottleException ex) {
        return ResponseEntity.status(ex.isOperatorAction()?503:429).header("Retry-After",Long.toString(ex.getRetrySeconds())).body(Map.of("message",ex.getMessage()));
    }

    @ExceptionHandler(com.broandbro.qrapp.exception.OpenAiImageGenerationException.class)
    public ResponseEntity<Map<String,String>> imageProviderFailure(com.broandbro.qrapp.exception.OpenAiImageGenerationException ex) {
        return ResponseEntity.status(503).body(Map.of("message",ex.getMessage()==null?"Image provider failed":ex.getMessage()));
    }

    private void requireBatchAccess(Long locationId, java.security.Principal principal){
        User user=userService.findByPhone(principal.getName()).orElseThrow();
        locationAccessService.requireLocationAccess(user,locationId);
    }
    private void requireNotQueued(Long locationId,Long id){
        if(imageBatches.hasActiveItem(locationId,id))throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"Item is already in an image generation batch. Cancel pending batch work before manual AI generation.");
    }
    @GetMapping("/image-batch")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    public Map<String,Object> imageBatch(@RequestParam Long locationId,java.security.Principal principal){requireBatchAccess(locationId,principal);return imageBatches.status(locationId);}
    @PostMapping("/image-batch")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    public ResponseEntity<Map<String,Object>> startImageBatch(@RequestParam Long locationId,java.security.Principal principal){requireBatchAccess(locationId,principal);return ResponseEntity.accepted().body(imageBatches.start(locationId,Integer.MAX_VALUE));}
    @PostMapping("/image-batch/{batchId}/{action}")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    public Map<String,Object> controlImageBatch(@RequestParam Long locationId,@PathVariable Long batchId,@PathVariable String action,java.security.Principal principal){requireBatchAccess(locationId,principal);return imageBatches.control(locationId,batchId,action);}

    /**
     * Manually trigger AI image generation for a menu item.
     * If an image already exists and {@code force=true} is not set, generation is skipped.
     */
    @PostMapping("/{id}/generate-image")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @Operation(summary = "Trigger AI image generation for a menu item")
    public ResponseEntity<String> generateImage(
            @PathVariable Long id,
            @RequestParam Long locationId,
            @RequestParam(defaultValue = "false") boolean force,
            java.security.Principal principal) {

        MenuItem menuItem = findMenuItemOrThrow(id, locationId, principal);
        requireNotQueued(locationId,id);
        log.info("[AdminAiImageController] generate-image requested for id={} force={}", id, force);

        imageGenerationService.generateImageForMenuItem(id, force);

        return ResponseEntity.accepted()
                .body("Image generation started for menu item '" + menuItem.getName() + "'. Check status endpoint.");
    }

    /**
     * Get current image generation status, URL, and error details.
     */
    @GetMapping("/{id}/image-status")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @Operation(summary = "Get AI image generation status for a menu item")
    public ResponseEntity<ImageGenerationStatusResponse> getImageStatus(
            @PathVariable Long id, @RequestParam Long locationId, java.security.Principal principal) {

        MenuItem menuItem = findMenuItemOrThrow(id, locationId, principal);

        ImageGenerationStatusResponse response = ImageGenerationStatusResponse.builder()
                .menuItemId(menuItem.getId())
                .menuItemName(menuItem.getName())
                .status(menuItem.getImageGenerationStatus())
                .imageUrl(menuItem.getImageUrl())
                .error(menuItem.getImageGenerationError())
                .imagePrompt(menuItem.getImagePrompt())
                .aiGeneratedImage(menuItem.getAiGeneratedImage())
                .build();

        return ResponseEntity.ok(response);
    }

    /**
     * Force regeneration of the AI image (ignores existing status).
     */
    @PostMapping("/{id}/regenerate-image")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @Operation(summary = "Force regenerate AI image for a menu item")
    public ResponseEntity<String> regenerateImage(
            @PathVariable Long id, @RequestParam Long locationId, java.security.Principal principal) {

        MenuItem menuItem = findMenuItemOrThrow(id, locationId, principal);
        log.info("[AdminAiImageController] regenerate-image requested for id={}", id);

        requireNotQueued(locationId,id);
        imageGenerationService.generateImageForMenuItem(id, true);

        return ResponseEntity.accepted()
                .body("Image regeneration started for menu item '" + menuItem.getName() + "'.");
    }

    @PostMapping("/generate-missing-images")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @Operation(summary = "Queue a bounded batch of menu items without images")
    public ResponseEntity<Map<String, Object>> generateMissingImages(
            @RequestParam Long locationId,
            @RequestParam(defaultValue = "3") int limit,
            java.security.Principal principal) {
        User user = userService.findByPhone(principal.getName()).orElseThrow();
        locationAccessService.requireLocationAccess(user, locationId);

        int safeLimit=Math.max(1,Math.min(limit,10));
        Map<String,Object> batch=imageBatches.start(locationId,safeLimit);
        Map<String,Object> response=new LinkedHashMap<>();
        List<?> items=(List<?>)batch.getOrDefault("items",List.of());
        response.put("requested",items.size());response.put("limit",safeLimit);
        response.put("itemIds",items.stream().map(row->((Map<?,?>)row).get("menu_item_id")).toList());
        return ResponseEntity.accepted().body(response);
    }

    @GetMapping("/image-generation-summary")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @Operation(summary = "Get menu image generation progress for a location")
    public ResponseEntity<Map<String, Object>> getImageGenerationSummary(
            @RequestParam Long locationId, java.security.Principal principal) {
        User user = userService.findByPhone(principal.getName()).orElseThrow();
        locationAccessService.requireLocationAccess(user, locationId);

        List<MenuItem> items = menuRepository.findByLocationIdAndIsDeletedFalse(locationId).stream()
                .filter(item -> item.getProductType() != com.broandbro.qrapp.enums.ProductType.RETAIL_PRODUCT).toList();
        long missing = items.stream().filter(item -> item.getImageUrl() == null || item.getImageUrl().isBlank()).count();
        long processing = items.stream().filter(item ->
                com.broandbro.qrapp.enums.ImageGenerationStatus.PROCESSING.equals(item.getImageGenerationStatus())).count();
        long failed = items.stream().filter(item ->
                com.broandbro.qrapp.enums.ImageGenerationStatus.FAILED.equals(item.getImageGenerationStatus())).count();

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("total", items.size());
        response.put("missing", missing);
        response.put("processing", processing);
        response.put("failed", failed);
        long completed = items.stream().filter(item ->
                com.broandbro.qrapp.enums.ImageGenerationStatus.COMPLETED.equals(item.getImageGenerationStatus())
                        && item.getImageUrl() != null && !item.getImageUrl().isBlank()).count();
        response.put("completed", completed);
        return ResponseEntity.ok(response);
    }

    /**
     * Synchronously generates up to 3 AI image options for the admin to preview and choose from.
     * Returns a list of uploaded image URLs.
     */
    @PostMapping("/{id}/generate-image-options")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @Operation(summary = "Generate 1 AI image option for a menu item. Supports additionalPrompt to refine.")
    public ResponseEntity<ImageGenerationOptionsResponse> generateImageOptions(
            @PathVariable Long id,
            @RequestParam Long locationId,
            @RequestBody(required = false) GenerateImageOptionsRequest request,
            java.security.Principal principal) {

        MenuItem menuItem = findMenuItemOrThrow(id, locationId, principal);

        imageBatches.releasePausedItemForManualPreview(locationId,id);
        int count = 1; // always 1 for now
        String additionalPrompt = (request != null) ? request.getAdditionalPrompt() : null;
        java.util.List<String> previousUrls = (request != null) ? request.getPreviousGeneratedUrls() : null;

        log.info("[AdminAiImageController] generate-image-options id={} count={} hasExtraPrompt={}",
                id, count, additionalPrompt != null && !additionalPrompt.isBlank());

        java.util.List<String> urls = imageGenerationService.generateImageOptions(id, count, additionalPrompt, previousUrls);

        String categoryName = menuItem.getCategory() != null ? menuItem.getCategory().getName() : null;
        String prompt = promptBuilder.buildFoodImagePrompt(
                menuItem.getName(), categoryName, menuItem.getIsVeg(),
                menuItem.getDescription(), additionalPrompt);

        ImageGenerationOptionsResponse response = ImageGenerationOptionsResponse.builder()
                .menuItemId(menuItem.getId())
                .menuItemName(menuItem.getName())
                .imageUrls(urls)
                .imagePrompt(prompt)
                .build();

        return ResponseEntity.ok(response);
    }

    /**
     * Applies one of the previously generated image options as the menu item's current image.
     */
    @PostMapping("/{id}/apply-generated-image")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @Caching(evict = {
        @CacheEvict(cacheNames = "menu", allEntries = true),
        @CacheEvict(cacheNames = "menuRecommended", allEntries = true)
    })
    @Operation(summary = "Apply a selected AI-generated image URL to a menu item")
    public ResponseEntity<String> applyGeneratedImage(
            @PathVariable Long id,
            @RequestParam Long locationId,
            @RequestBody ApplyGeneratedImageRequest request,
            java.security.Principal principal) {

        MenuItem menuItem = findMenuItemOrThrow(id, locationId, principal);
        log.info("[AdminAiImageController] apply-generated-image for id={} url={}", id, request.getImageUrl());

        imageGenerationService.applyGeneratedImage(id, request.getImageUrl(), request.getAllGeneratedUrls());

        return ResponseEntity.ok("Image applied to menu item '" + menuItem.getName() + "'.");
    }

    // -------------------------------------------------------------------------
    // Private helpers
    // -------------------------------------------------------------------------

    private MenuItem findMenuItemOrThrow(Long id, Long locationId, java.security.Principal principal) {
        User user = userService.findByPhone(principal.getName()).orElseThrow();
        locationAccessService.requireLocationAccess(user, locationId);
        return menuRepository.findByIdAndLocationId(id, locationId)
                .orElseThrow(() -> new MenuItemNotFoundException(id));
    }
}
