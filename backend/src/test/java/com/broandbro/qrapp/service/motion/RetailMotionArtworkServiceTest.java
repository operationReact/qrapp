package com.broandbro.qrapp.service.motion;

import com.broandbro.qrapp.entity.Category;
import com.broandbro.qrapp.entity.LocationProduct;
import com.broandbro.qrapp.entity.Product;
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
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class RetailMotionArtworkServiceTest {

    private final CategoryRepository categories = mock(CategoryRepository.class);
    private final LocationProductRepository assignments = mock(LocationProductRepository.class);
    private final LocationAccessService access = mock(LocationAccessService.class);
    private final ImageGenerationService ai = mock(ImageGenerationService.class);
    private final ImageStorageService storage = mock(ImageStorageService.class);
    private final ObjectMapper mapper = new ObjectMapper();
    private final User admin = mock(User.class);
    private Category category;
    private RetailMotionArtworkService service;

    @BeforeEach
    void setUp() {
        category = new Category();
        category.setId(7L);
        category.setName("Chips");
        category.setCategoryType(CategoryService.MRP_PRODUCT_CATEGORY);
        when(categories.findByIdAndLocationIdAndIsDeletedFalse(7L, 1L)).thenReturn(Optional.of(category));
        when(categories.save(any(Category.class))).thenAnswer(inv -> inv.getArgument(0));
        when(storage.uploadImageWithKey(any(), anyString(), anyString(), eq("image/png"))).thenAnswer(inv ->
                new ImageStorageService.StoredImage("https://cdn.test/" + inv.getArgument(1) + "/" + inv.getArgument(2),
                        inv.getArgument(1) + "/" + inv.getArgument(2)));
        when(assignments.findByLocationIdOrderByProductNameAsc(1L)).thenReturn(List.of(
                assignment("Chips", "Salted Potato Chips"), assignment("Drinks", "Cola Can"), assignment("chips ", "Masala Wafers")));
        service = new RetailMotionArtworkService(categories, assignments, access, ai, storage, new RetailMotionPromptBuilder(), mapper);
    }

    @Test
    void generatesADraftFromTheCategorysOwnProductsWithoutPublishingIt() throws IOException {
        category.setMotionArtwork("{\"hero\":{\"url\":\"https://cdn.test/old/hero.png\"}}");
        when(ai.generateImageFromPrompt(anyString(), eq("1024x1024"))).thenReturn(cleanAtlas());

        RetailMotionArtworkService.MotionPreview preview = service.generate(1L, 7L, "bright", admin);

        verify(access).requireLocationAccess(admin, 1L);
        verify(ai).generateImageFromPrompt(argThat(p -> p.contains("Salted Potato Chips; Masala Wafers") && !p.contains("Cola")), eq("1024x1024"));
        JsonNode draft = preview.draft();
        assertThat(draft.path("version").asInt()).isEqualTo(1);
        assertThat(draft.path("hero").path("url").asText()).startsWith("https://cdn.test/categories/7/motion/").endsWith("/hero.png");
        assertThat(draft.path("companions")).hasSize(2);
        assertThat(draft.path("pieces")).hasSize(4);
        assertThat(draft.path("palette").path("accent").asText()).matches("#[0-9a-f]{6}");
        // Published artwork untouched until publish.
        assertThat(category.getMotionArtwork()).contains("old/hero.png");
        assertThat(preview.published().path("hero").path("url").asText()).isEqualTo("https://cdn.test/old/hero.png");
        verify(storage, never()).deleteImageByUrl(anyString());
    }

    @Test
    void publishPromotesTheServerHeldDraftAndCleansUpTheReplacedLayers() throws IOException {
        when(ai.generateImageFromPrompt(anyString(), anyString())).thenReturn(cleanAtlas());
        category.setMotionArtwork("{\"hero\":{\"url\":\"https://cdn.test/old/hero.png\"},\"companions\":[{\"url\":\"https://cdn.test/old/c1.png\"}],\"pieces\":[]}");
        service.generate(1L, 7L, null, admin);
        String draft = category.getMotionArtworkDraft();

        Category published = service.publish(1L, 7L, admin);

        assertThat(published.getMotionArtwork()).isEqualTo(draft);
        assertThat(published.getMotionArtworkDraft()).isNull();
        verify(storage).deleteImageByUrl("https://cdn.test/old/hero.png");
        verify(storage).deleteImageByUrl("https://cdn.test/old/c1.png");
    }

    @Test
    void regeneratingDeletesTheUnpublishedPreviousDraft() throws IOException {
        when(ai.generateImageFromPrompt(anyString(), anyString())).thenReturn(cleanAtlas());
        service.generate(1L, 7L, null, admin);
        String firstHero = mapper.readTree(category.getMotionArtworkDraft()).path("hero").path("url").asText();
        service.generate(1L, 7L, null, admin);
        verify(storage).deleteImageByUrl(firstHero);
    }

    @Test
    void publishingWithoutADraftIsRefused() {
        assertThatThrownBy(() -> service.publish(1L, 7L, admin)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void retriesOnceThenExplainsWhyTheArtworkWasRejected() throws IOException {
        BufferedImage flat = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_RGB);
        when(ai.generateImageFromPrompt(anyString(), anyString())).thenReturn(png(flat));
        assertThatThrownBy(() -> service.generate(1L, 7L, null, admin))
                .isInstanceOf(OpenAiImageGenerationException.class)
                .hasMessageContaining("clean layers");
        verify(ai, times(RetailMotionArtworkService.MAX_ATTEMPTS)).generateImageFromPrompt(anyString(), anyString());
        verify(storage, never()).uploadImageWithKey(any(), anyString(), anyString(), anyString());
    }

    @Test
    void menuCategoriesAreNotEligible() {
        category.setCategoryType(CategoryService.MENU_CATEGORY);
        assertThatThrownBy(() -> service.generate(1L, 7L, null, admin)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(ai);
    }

    @Test
    void removeClearsPublishedArtwork() {
        category.setMotionArtwork("{\"hero\":{\"url\":\"https://cdn.test/old/hero.png\"}}");
        Category removed = service.remove(1L, 7L, admin);
        assertThat(removed.getMotionArtwork()).isNull();
        verify(storage).deleteImageByUrl("https://cdn.test/old/hero.png");
    }

    @Test
    void waitsForTheSharedImagePacingSlotInsteadOfFailing() throws IOException {
        List<Long> waits = new java.util.ArrayList<>();
        service.sleeper = waits::add;
        when(ai.generateImageFromPrompt(anyString(), anyString()))
                .thenThrow(new ImageProviderThrottleException("Waiting for shared image API pacing", 12, false, true))
                .thenReturn(cleanAtlas());

        RetailMotionArtworkService.MotionPreview preview = service.generate(1L, 7L, null, admin);

        assertThat(waits).containsExactly(12_000L);
        assertThat(preview.draft().path("hero").path("url").asText()).endsWith("/hero.png");
        verify(ai, times(2)).generateImageFromPrompt(anyString(), anyString());
    }

    @Test
    void realProviderLimitsAndBillingProblemsAreNotWaitedOut() {
        service.sleeper = millis -> { throw new AssertionError("must not wait"); };
        when(ai.generateImageFromPrompt(anyString(), anyString()))
                .thenThrow(new ImageProviderThrottleException("quota", 60, true, false));
        assertThatThrownBy(() -> service.generate(1L, 7L, null, admin)).isInstanceOf(ImageProviderThrottleException.class);
        verify(ai, times(1)).generateImageFromPrompt(anyString(), anyString());
    }

    @Test
    void neverWaitsPastTheProxyTimeout() {
        java.util.concurrent.atomic.AtomicLong now = new java.util.concurrent.atomic.AtomicLong(0);
        service.clock = new java.time.Clock() {
            public java.time.ZoneId getZone() { return java.time.ZoneOffset.UTC; }
            public java.time.Clock withZone(java.time.ZoneId zone) { return this; }
            public java.time.Instant instant() { return java.time.Instant.ofEpochMilli(now.get()); }
        };
        service.sleeper = now::addAndGet;
        when(ai.generateImageFromPrompt(anyString(), anyString())).thenAnswer(inv -> {
            now.addAndGet(50_000); // a slow provider call that then hits pacing again
            throw new ImageProviderThrottleException("Waiting for shared image API pacing", 20, false, true);
        });
        assertThatThrownBy(() -> service.generate(1L, 7L, null, admin)).isInstanceOf(ImageProviderThrottleException.class);
        assertThat(now.get()).isLessThanOrEqualTo(RetailMotionArtworkService.REQUEST_BUDGET_MS);
    }

    @Test
    void skipsTheRetryWhenTheFirstAttemptUsedUpTheTimeBudget() throws IOException {
        java.util.concurrent.atomic.AtomicLong now = new java.util.concurrent.atomic.AtomicLong(0);
        service.clock = new java.time.Clock() {
            public java.time.ZoneId getZone() { return java.time.ZoneOffset.UTC; }
            public java.time.Clock withZone(java.time.ZoneId zone) { return this; }
            public java.time.Instant instant() { return java.time.Instant.ofEpochMilli(now.get()); }
        };
        BufferedImage flat = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_RGB);
        byte[] unusable = png(flat);
        when(ai.generateImageFromPrompt(anyString(), anyString())).thenAnswer(inv -> {
            now.addAndGet(70_000);
            return unusable;
        });
        assertThatThrownBy(() -> service.generate(1L, 7L, null, admin))
                .isInstanceOf(OpenAiImageGenerationException.class)
                .hasMessageContaining("clean layers");
        verify(ai, times(1)).generateImageFromPrompt(anyString(), anyString());
    }

    private static LocationProduct assignment(String categoryName, String productName) {
        Product product = new Product();
        product.setName(productName);
        LocationProduct lp = new LocationProduct();
        lp.setCategoryName(categoryName);
        lp.setProduct(product);
        return lp;
    }

    private static byte[] cleanAtlas() throws IOException {
        BufferedImage image = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(new Color(255, 0, 255));
        g.fillRect(0, 0, 1024, 1024);
        g.setColor(new Color(230, 120, 20));
        g.fillRoundRect(150, 80, 220, 340, 40, 40);
        g.setColor(new Color(30, 160, 90));
        g.fillOval(640, 120, 240, 260);
        g.setColor(new Color(40, 120, 220));
        g.fillRect(140, 620, 160, 300);
        g.setColor(new Color(240, 200, 80));
        for (int i = 0; i < 4; i++) g.fillOval(570 + (i % 2) * 200, 600 + (i / 2) * 200, 90, 70);
        g.dispose();
        return png(image);
    }

    private static byte[] png(BufferedImage image) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }
}
