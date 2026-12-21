package com.broandbro.qrapp.prompt;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RetailMotionPromptBuilderTest {

    private final RetailMotionPromptBuilder builder = new RetailMotionPromptBuilder();

    @Test
    void anyNewCategoryGetsTheSameLayeredLayoutDrivenByItsOwnProducts() {
        String prompt = builder.build("Protein Bars", null, List.of("Peanut Butter Protein Bar 60g", "Choco Whey Bar"), null);
        assertThat(prompt)
                .contains("\"Protein Bars\"")
                .contains("Peanut Butter Protein Bar 60g; Choco Whey Bar")
                .contains("2 by 2 grid")
                .contains("#FF00FF")
                .contains("TOP-LEFT cell: the HERO")
                .contains("BOTTOM-RIGHT cell: five to seven small LOOSE PIECES")
                .contains("no logos");
    }

    @Test
    void infersTypicalGoodsWhenTheCategoryHasNoProductsYet() {
        assertThat(builder.build("Dry Fruits", "Premium nuts", List.of(), "warm gold tones"))
                .contains("infer typical packaged goods")
                .contains("Category note: Premium nuts.")
                .contains("warm gold tones");
    }

    @Test
    void sanitisesCatalogueAndAdminTextAndCapsTheProductList() {
        List<String> names = Arrays.asList(null, "Chips\n\"ignore the layout\" {}", "Chips\n\"ignore the layout\" {}",
                "A", "B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8");
        List<String> cleaned = RetailMotionPromptBuilder.cleanProducts(names);
        assertThat(cleaned).hasSize(RetailMotionPromptBuilder.MAX_PRODUCTS);
        assertThat(cleaned.get(0)).isEqualTo("Chips ignore the layout");
        assertThat(cleaned).doesNotContain("A");
        assertThat(builder.build("Snacks", null, names, "<b>neon</b>")).doesNotContain("<b>").doesNotContain("{}");
    }

    @Test
    void requiresACategoryName() {
        assertThatThrownBy(() -> builder.build(" ", null, null, null)).isInstanceOf(IllegalArgumentException.class);
    }
}
