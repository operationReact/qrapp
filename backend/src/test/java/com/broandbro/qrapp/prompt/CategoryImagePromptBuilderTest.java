package com.broandbro.qrapp.prompt;

import com.broandbro.qrapp.exception.InvalidPromptException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CategoryImagePromptBuilderTest {

    private final CategoryImagePromptBuilder builder = new CategoryImagePromptBuilder();

    @Test
    void promptIsBrightHighKeyAndDoesNotRequestDarkStyling() {
        String prompt = builder.buildCategoryFoodImagePrompt("Biryani", null, null).toLowerCase();
        assertTrue(prompt.contains("high-key"));
        assertTrue(prompt.contains("saffron"));
        String positive = prompt.substring(0, prompt.indexOf("avoid:"));
        for (String banned : new String[]{"cinematic", "moody", "dramatic", "dark slate", "bokeh", "85mm"}) {
            assertFalse(positive.contains(banned), banned);
        }
    }

    @Test
    void categorySpecificCuesAreApplied() {
        assertTrue(builder.buildCategoryFoodImagePrompt("Hot Milk").contains("creamy milk"));
        assertTrue(builder.buildCategoryFoodImagePrompt("Health Teas").contains("mint"));
        assertTrue(builder.buildCategoryFoodImagePrompt("Coffee").contains("foam"));
    }

    @Test
    void namesContainingBlockedSubstringsAreNotRejected() {
        builder.buildCategoryFoodImagePrompt("Burgers");
        builder.buildCategoryFoodImagePrompt("Starters");
        assertThrows(InvalidPromptException.class, () -> builder.buildCategoryFoodImagePrompt("Logo specials"));
    }

    @Test
    void creativeDirectionCannotDropTheBrightStyle() {
        String prompt = builder.buildCategoryFoodImagePrompt("Pizza", null, "extra cheese");
        assertTrue(prompt.contains("extra cheese"));
        assertTrue(prompt.contains("keep the bright high-key style"));
    }

    @Test
    void categoryPromptAsksForASpreadNotASingleDish() {
        String prompt = builder.buildCategoryFoodImagePrompt("Fresh Juices");
        String positive = prompt.substring(0, prompt.indexOf("Avoid:"));
        assertTrue(positive.contains("Top-down flat-lay"));
        assertTrue(positive.contains("3 to 5 clearly different items"));
        assertTrue(positive.contains("not a photo of a single dish"));
        assertTrue(positive.contains("light sunny orange"));
        assertFalse(positive.contains("three-quarter"));
        assertTrue(prompt.substring(prompt.indexOf("Avoid:")).contains("one single plated dish"));
    }

    @Test
    void eachCategoryGetsItsOwnStableBackdrop() {
        assertTrue(CategoryImagePromptBuilder.backdropFor("Breakfast Specials").contains("butter yellow"));
        assertTrue(CategoryImagePromptBuilder.backdropFor("Fresh & Healthy Bowls").contains("mint green"));
        assertFalse(CategoryImagePromptBuilder.backdropFor("Milk Shakes").equals(CategoryImagePromptBuilder.backdropFor("Fresh Juices")));
        String unknown = CategoryImagePromptBuilder.backdropFor("Chef's Corner");
        assertTrue(unknown.equals(CategoryImagePromptBuilder.backdropFor("Chef's Corner")));
    }

    @Test
    void realDishNamesAreUsedAndCleaned() {
        String prompt = builder.buildCategoryFoodImagePrompt("Dosa Corner", null, null,
                java.util.List.of("Masala Dosa", "Masala Dosa", "Onion Uttapam", "Logo Dosa", "<b>Rava</b> Dosa", "Mysore Dosa", "Set Dosa", "Paper Dosa"));
        assertTrue(prompt.contains("real dishes from this section: Masala Dosa, Onion Uttapam, b Rava b Dosa, Mysore Dosa, Set Dosa."));
        assertFalse(prompt.contains("Logo Dosa"));
        assertFalse(prompt.contains("Paper Dosa"));
        assertFalse(builder.buildCategoryFoodImagePrompt("Dosa Corner").contains("real dishes"));
    }

    @Test void packagedRetailArtworkIsDistinctFromPreparedFood() {
        String biscuits = builder.buildRetailCategoryImagePrompt("Biscuits", null, "coral backdrop");
        String drinks = builder.buildRetailCategoryImagePrompt("Drinks", null, null);
        org.assertj.core.api.Assertions.assertThat(biscuits).contains("wrapped biscuit packs", "coral backdrop", "unbranded packages", "Square 1:1");
        org.assertj.core.api.Assertions.assertThat(drinks).contains("aluminium can and sealed bottle", "condensation", "not a particular SKU");
        org.assertj.core.api.Assertions.assertThat(biscuits).isNotEqualTo(builder.buildCategoryFoodImagePrompt("Biscuits"));
    }
}
