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
    @Test void mobileCropSafeCompositionAndDishSpecificAngles() {
        String drink=builder.buildFoodImagePrompt("Oats Banana Smoothie","Breakfast Specials",true);
        assertThat(drink).contains("V5","1.45:1","central 64 percent","complete upright glass","natural white balance","creamy drink").doesNotContain("cooked oat texture");
        assertThat(builder.buildFoodImagePrompt("Healthy Oat Meal","Breakfast Specials",true)).contains("cooked oat texture","visible food surface");
        assertThat(builder.buildFoodImagePrompt("Peanut Butter Toast","Breakfast Specials",true)).contains("named peanut butter spread","35-to-45-degree","no extra sides");
        assertThat(builder.buildFoodImagePrompt("Puri Bhaji","Breakfast Specials",true)).contains("puffed golden puri","60-degree","no invented accompaniments");
        assertThat(builder.buildFoodImagePrompt("Chapathi Combo","Lunch Meals",true,"2 chapathis, dal only, no rice")).contains("2 chapathis, dal only, no rice","specified components","central 64 percent");
        assertThat(builder.buildFoodImagePrompt("Combo Meal","Lunch Meals",false)).contains("never guess separate combo components");
        assertThat(builder.buildFoodImagePrompt("Oreo Vanilla Creme 120g","Packaged Snacks",true)).contains("120g","complete package","admin verifies").doesNotContain("Camera and composition:");
        assertThat(new com.broandbro.qrapp.config.ProductAiImageProperties().getPromptTemplate()).contains("reference package design","central 64 percent","front label unobstructed");
    }
    @Test void premiumV4PreservesTheDishWhileIncreasingNaturalContrast() {
        String combo=builder.buildFoodImagePrompt("Chapathi Combo","Lunch Meals",true,"2 chapathis, yellow dal and no rice","warmer light");
        assertThat(combo).contains("V5","2 chapathis, yellow dal and no rice","rich natural sauce colours","clear midtone contrast",
                "clear separation between food, plate and background","do not bleach the food","not a beige-on-beige wash",
                "Do not add unlisted sides","warmer light","central 64 percent");
        assertThat(builder.buildFoodImagePrompt("Idli","Breakfast Specials",true))
                .contains("luminous natural whites","only when consistent","never invent colourful ingredients");
        assertThat(builder.buildFoodImagePrompt("Oats Banana Smoothie","Breakfast Specials",true))
                .contains("refreshing beverage photography","natural flavour colour","condensation only if chilled")
                .doesNotContain("fresh breakfast cafe photography");
        assertThat(builder.buildFoodImagePrompt("Tea","Beverages",true)).contains("rich natural tea or coffee tones","no unlisted foam");
        assertThat(builder.buildFoodImagePrompt("Brownie","Desserts",true)).contains("luxurious dessert photography","no invented toppings");
        assertThat(builder.buildFoodImagePrompt("Mini Samosa","Evening Snacks",true)).contains("appetising snack photography","no unlisted dips");
        assertThat(builder.buildFoodImagePrompt("Healthy Oat Meal","Breakfast Specials",true)).contains("preserve naturally pale food");
        assertThat(builder.buildFoodImagePrompt("Oreo Vanilla Creme 120g","Packaged Snacks",true))
                .contains("Never boost or alter the package colours","no culinary styling")
                .doesNotContain("Dish-specific art direction","rich natural sauce colours","naturally vibrant colour grading");
    }
    @Test void drinksShowTheFruitTheyAreMadeFrom() {
        for (String[] c : new String[][]{{"Watermelon Juice","red watermelon wedges"},{"Muskmelon Juice","muskmelon wedge"},
                {"Pineapple Milk Shake","pineapple ring"},{"Papaya Milk Shake","halved papaya"},{"Lemon Soda","halved lemon"},{"Butter Milk","thick white curd"}}) {
            String prompt=builder.buildFoodImagePrompt(c[0],"Juice",true);
            assertThat(prompt).as(c[0]).contains("Serving scene",c[1],"nothing extra in it","complete upright glass")
                    .doesNotContain("no extra fruit","no unlisted ice","Do not add unlisted sides","do not add vegetables");
        }
        assertThat(builder.buildFoodImagePrompt("Pineapple Juice","Juice",true)).doesNotContain("red apple");
        assertThat(builder.buildFoodImagePrompt("Custard Apple Shake","Milk Shakes",true)).contains("custard apple halves").doesNotContain("red apple");
        assertThat(builder.buildFoodImagePrompt("Watermelon","Juice",true)).contains("red watermelon wedges");
    }
    @Test void dosasComeWithChutneysUnlessTheDescriptionSaysOtherwise() {
        for (String name : new String[]{"Masala Dosa","Ghee Karam Dosa","Uthappam","Idli","Upma"})
            assertThat(builder.buildFoodImagePrompt(name,"Breakfast",true)).as(name)
                    .contains("coconut chutney","tomato chutney","follow the description instead").doesNotContain("no extra dip or sides","Do not add unlisted sides");
        assertThat(builder.buildFoodImagePrompt("Plain Dosa","Breakfast",true,"Served without any chutney")).doesNotContain("Serving scene");
    }
    @Test void otherDishesStayExactlyAsListed() {
        for (String[] c : new String[][]{{"White Sauce Pasta","Pasta"},{"Veg Cheese Sandwich","The Sandwich Bar"},{"Dosa Combo","Breakfast"},
                {"Lemon Rice","Flavoured Rice"},{"Lemon Tea","Beverages"},{"Lemon Tea","Juice"},{"Coca-Cola Can 300ml","Packaged Drinks"}})
            assertThat(builder.buildFoodImagePrompt(c[0],c[1],true)).as(c[0]).doesNotContain("Serving scene");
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

    @Test void previewPreservesProviderThrottleWithoutWrappingItAsGeneric500() {
        var repo = org.mockito.Mockito.mock(com.broandbro.qrapp.repository.MenuRepository.class);
        var ai = org.mockito.Mockito.mock(com.broandbro.qrapp.service.ai.ImageGenerationService.class);
        var storage = org.mockito.Mockito.mock(com.broandbro.qrapp.storage.ImageStorageService.class);
        var item = org.mockito.Mockito.mock(com.broandbro.qrapp.entity.MenuItem.class);
        var location = com.broandbro.qrapp.entity.Location.builder().id(7L).build();
        org.mockito.Mockito.when(repo.findById(11L)).thenReturn(java.util.Optional.of(item));
        org.mockito.Mockito.when(item.getName()).thenReturn("Full Meal Thali");
        org.mockito.Mockito.when(item.getLocation()).thenReturn(location);
        org.mockito.Mockito.when(item.getIsVeg()).thenReturn(true);
        var providerFailure = new com.broandbro.qrapp.exception.ImageProviderThrottleException("Provider rate limit", 30, false, false);
        org.mockito.Mockito.when(ai.generateFoodImage("Full Meal Thali", null, true, null, null)).thenThrow(providerFailure);
        var service = new com.broandbro.qrapp.service.ai.MenuItemImageGenerationService(repo, ai, storage, builder, Runnable::run);
        assertThatThrownBy(() -> service.generateImageOptions(11L, 1)).isSameAs(providerFailure);
        org.mockito.Mockito.verifyNoInteractions(storage);
    }
    @Test void imageControllerReturnsRealConflictAndRetryStatus() {
        var controller = new com.broandbro.qrapp.controller.AdminAiImageController(null,null,null,null,null,null);
        var conflict = controller.imageRequestRejected(new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"Batch active"));
        assertThat(conflict.getStatusCode().value()).isEqualTo(409);
        assertThat(conflict.getBody()).containsEntry("message","Batch active");
        var throttle = controller.imageProviderThrottle(new com.broandbro.qrapp.exception.ImageProviderThrottleException("Rate limited",30,false,false));
        assertThat(throttle.getStatusCode().value()).isEqualTo(429);
        assertThat(throttle.getHeaders().getFirst("Retry-After")).isEqualTo("30");
    }
}
