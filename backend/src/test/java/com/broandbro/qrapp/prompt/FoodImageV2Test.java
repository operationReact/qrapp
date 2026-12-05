package com.broandbro.qrapp.prompt;

import com.broandbro.qrapp.config.OpenAiProperties;
import org.junit.jupiter.api.Test;
import java.awt.image.BufferedImage;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import static org.assertj.core.api.Assertions.*;

class FoodImageV2Test {
    private final FoodImagePromptBuilder builder = new FoodImagePromptBuilder();

    @Test void preservesActualPortionsAndNegativeIngredientInstructions() {
        String prompt = builder.buildFoodImagePrompt("Mini Samosa Cheese Corn (4pcs)", "Evening Snacks", true,
                "4 pieces, no onion, cheese and corn filling", "golden crust");
        assertThat(prompt).contains("4 pieces, no onion, cheese and corn filling", "actual menu portion", "bright photography", "golden crust");
        assertThat(prompt).doesNotContain("cinematic lighting", "dark slate");
    }
    @Test void handlesDishIdentityWithoutInventedCurryOrSides() {
        assertThat(builder.buildFoodImagePrompt("Paneer Cheese Sandwich", "Sandwiches", true))
                .contains("actual filling").doesNotContain("thick gravy");
        assertThat(builder.buildFoodImagePrompt("Oats Banana Smoothie", "Breakfast Specials", true))
                .contains("creamy drink").doesNotContain("porridge");
        assertThat(builder.buildFoodImagePrompt("Coca-Cola Can 300ml", "Packaged Drinks", true))
                .contains("Single packaged product", "300ml", "admin verifies");
    }
    @Test void economicalDefaults() {
        OpenAiProperties props = new OpenAiProperties();
        assertThat(props.getImageModel()).isEqualTo("gpt-image-2");
        assertThat(props.getImageQuality()).isEqualTo("low");
        assertThat(props.getMaxRetries()).isEqualTo(1);
    }
    @Test void categoryRejectsDarkImageWithoutSecondGeneration() throws Exception {
        BufferedImage image = new BufferedImage(256, 256, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        assertThatThrownBy(() -> CategoryImageQuality.requireAcceptable(out.toByteArray(), true))
                .hasMessageContaining("too dark");
        image.createGraphics().dispose();
        for (int y=0;y<256;y++) for(int x=0;x<256;x++) image.setRGB(x,y,Color.WHITE.getRGB());
        out.reset();
        ImageIO.write(image, "png", out);
        assertThatThrownBy(() -> CategoryImageQuality.requireAcceptable(out.toByteArray(), true)).hasMessageContaining("nearly uniform");
        for (int y=64;y<192;y++) for(int x=64;x<192;x++) image.setRGB(x,y,new Color(190,190,190).getRGB());
        out.reset(); ImageIO.write(image,"png",out);
        assertThat(CategoryImageQuality.requireAcceptable(out.toByteArray(), true)).isNotEmpty();
    }
}
