package com.broandbro.qrapp.service.motion;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MotionAtlasProcessorTest {

    private static final Color KEY = new Color(255, 0, 255);

    @Test
    void cutsTheSpriteSheetIntoTransparentLayersAndIndividualPieces() throws IOException {
        byte[] atlas = atlas(g -> {
            g.setColor(new Color(220, 30, 40));
            g.fillRoundRect(150, 80, 220, 340, 40, 40);
            // A magenta detail fully inside the hero must survive (flood fill only removes edge-connected key).
            g.setColor(KEY);
            g.fillOval(240, 200, 40, 40);
            g.setColor(new Color(240, 190, 40));
            g.fillOval(640, 120, 240, 260);
            g.setColor(new Color(40, 120, 220));
            g.fillRect(140, 620, 160, 300);
            g.setColor(new Color(230, 170, 60));
            for (int i = 0; i < 6; i++) g.fillOval(560 + (i % 3) * 130, 580 + (i / 3) * 180, 70 + i * 6, 50 + i * 4);
        });

        MotionAtlasProcessor.Result result = MotionAtlasProcessor.process(atlas);

        BufferedImage hero = read(result.hero().png());
        assertThat(hero.getColorModel().hasAlpha()).isTrue();
        assertThat(alpha(hero, 0, 0)).isZero();
        assertThat(alpha(hero, hero.getWidth() / 2, hero.getHeight() / 2 - 40)).isEqualTo(255);
        // Inner magenta detail kept: centre of the oval relative to the trimmed hero.
        assertThat(alpha(hero, 240 + 20 - 144, 200 + 20 - 74)).isEqualTo(255);
        assertThat(result.hero().width()).isBetween(220, 245);
        assertThat(result.pieces()).hasSize(6);
        assertThat(result.pieces().get(0).width()).isGreaterThanOrEqualTo(result.pieces().get(5).width());
        assertThat(result.palette().accent()).startsWith("#");
        int accent = Integer.parseInt(result.palette().accent().substring(1), 16);
        assertThat((accent >> 16) & 0xFF).isGreaterThan(180); // red packaging → red accent
        assertThat(accent & 0xFF).isLessThan(90);
    }

    @Test
    void edgesAreUnmixedFromTheKeyColourSoThereIsNoPinkHalo() {
        int[] key = {255, 0, 255};
        // 50% blend of pure red with magenta.
        int blended = (0xFF << 24) | (255 << 16) | (0 << 8) | 128;
        int unmixed = MotionAtlasProcessor.unmix(blended, key, 0.5);
        assertThat((unmixed >>> 24)).isBetween(126, 129);
        assertThat(unmixed & 0xFF).isLessThan(5);
        assertThat((unmixed >> 16) & 0xFF).isEqualTo(255);
    }

    @Test
    void rejectsACroppedHero() throws IOException {
        byte[] atlas = atlas(g -> {
            g.setColor(new Color(220, 30, 40));
            g.fillRect(0, 60, 400, 380); // touches the left cell edge
            g.setColor(new Color(240, 190, 40));
            g.fillOval(640, 120, 240, 260);
            g.setColor(new Color(40, 120, 220));
            g.fillRect(140, 620, 160, 300);
        });
        assertThatThrownBy(() -> MotionAtlasProcessor.process(atlas))
                .isInstanceOf(MotionAtlasProcessor.RejectedAtlasException.class)
                .hasMessageContaining("cut off");
    }

    @Test
    void rejectsAMissingCompanion() throws IOException {
        byte[] atlas = atlas(g -> {
            g.setColor(new Color(220, 30, 40));
            g.fillRoundRect(150, 80, 220, 340, 40, 40);
            g.setColor(new Color(40, 120, 220));
            g.fillRect(140, 620, 160, 300);
        });
        assertThatThrownBy(() -> MotionAtlasProcessor.process(atlas))
                .isInstanceOf(MotionAtlasProcessor.RejectedAtlasException.class)
                .hasMessageContaining("first companion");
    }

    @Test
    void rejectsABusyPhotographicBackground() throws IOException {
        BufferedImage image = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_RGB);
        java.util.Random random = new java.util.Random(7);
        for (int y = 0; y < 1024; y++) {
            for (int x = 0; x < 1024; x++) image.setRGB(x, y, random.nextInt(0xFFFFFF));
        }
        assertThatThrownBy(() -> MotionAtlasProcessor.process(png(image)))
                .isInstanceOf(MotionAtlasProcessor.RejectedAtlasException.class)
                .hasMessageContaining("flat background");
    }

    @Test
    void usesRealTransparencyWhenTheProviderReturnsIt() throws IOException {
        BufferedImage image = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = image.createGraphics();
        g.setColor(new Color(20, 140, 90));
        g.fillOval(160, 100, 200, 300);
        g.fillOval(660, 120, 200, 260);
        g.fillOval(160, 620, 180, 260);
        g.dispose();
        MotionAtlasProcessor.Result result = MotionAtlasProcessor.process(png(image));
        assertThat(result.hero().coverage()).isGreaterThan(0.1);
        assertThat(result.pieces()).isEmpty();
    }

    // ── helpers ──

    private static byte[] atlas(Consumer<Graphics2D> paint) throws IOException {
        BufferedImage image = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setColor(KEY);
        g.fillRect(0, 0, 1024, 1024);
        paint.accept(g);
        g.dispose();
        return png(image);
    }

    private static byte[] png(BufferedImage image) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    private static BufferedImage read(byte[] png) throws IOException {
        return ImageIO.read(new ByteArrayInputStream(png));
    }

    private static int alpha(BufferedImage image, int x, int y) {
        return image.getRGB(x, y) >>> 24;
    }
}
