package com.broandbro.qrapp.prompt;

import org.springframework.stereotype.Component;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Prompt for the layered motion sprite sheet of an MRP product category.
 *
 * <p>Nothing here is keyed to particular category names: the model is told the category
 * name, its description and the real product names stocked in it, and decides what the
 * hero pack, the two companions and the loose pieces should be. That is what lets a brand-new
 * category ("Protein Bars", "Instant Noodles", "Dry Fruits") animate on its own.
 *
 * <p>The layout contract (2×2 grid on flat magenta, one subject per cell, nothing touching the
 * cell edges) is what {@code MotionAtlasProcessor} relies on to cut out clean layers.
 */
@Component
public class RetailMotionPromptBuilder {

    public static final String ATLAS_SIZE = "1024x1024";
    static final int MAX_PRODUCTS = 8;

    public String build(String categoryName, String description, List<String> productNames, String creativeDirection) {
        if (categoryName == null || categoryName.isBlank()) {
            throw new IllegalArgumentException("Category name is required");
        }
        String name = clean(categoryName, 60);
        List<String> products = cleanProducts(productNames);
        String stock = products.isEmpty()
                ? "No products are listed yet, so infer typical packaged goods sold under this category in an Indian convenience store."
                : "Products actually stocked in this category include: " + String.join("; ", products)
                  + ". Base the items on these product types (generic look, never their real branding).";
        String context = description == null || description.isBlank() ? "" : " Category note: " + clean(description, 200) + ".";
        String direction = creativeDirection == null || creativeDirection.isBlank() ? "" :
                " Admin styling preference (apply only to the items, never to the background or layout): "
                + clean(creativeDirection, 300) + ".";

        return "Create a SPRITE SHEET of four separate cut-out 3D product renders for animating the retail category \""
                + name + "\" in a food-ordering app. " + stock + context + direction
                + " LAYOUT, strictly followed: a perfect 2 by 2 grid of four equal square cells on ONE completely flat, uniform, "
                + "pure magenta background (#FF00FF) everywhere, with no gradient, vignette, floor, shadow, reflection, border, "
                + "grid lines or texture. Each cell holds exactly one subject, centred, filling about 60 percent of the cell, "
                + "with clear magenta margin on all four sides; nothing may touch or cross a cell edge. "
                + "TOP-LEFT cell: the HERO, the single most iconic sealed package for this category, upright, slightly turned "
                + "three-quarter view, bold and instantly recognisable as this category at thumbnail size. "
                + "TOP-RIGHT cell: a DIFFERENT companion package or container from the same category, different shape and colour from the hero. "
                + "BOTTOM-LEFT cell: a third, smaller companion item from the same category, again a different form. "
                + "BOTTOM-RIGHT cell: five to seven small LOOSE PIECES of what is inside these packs (for example individual "
                + "chips, biscuits, candies, nuts or ice cubes, whatever truly belongs to this category), each piece clearly "
                + "separated from the others by magenta space, none overlapping. "
                + "STYLE: premium stylised 3D commercial render, soft rounded forms, glossy realistic packaging materials, "
                + "crisp rim light, rich saturated colours, sharp clean silhouettes with no motion blur, no drop shadows and no "
                + "contact shadows. Never use magenta or hot pink on the items themselves. "
                + "Packaging must be generic and unbranded: no logos, trademarks, real product names, words, letters, numbers, "
                + "prices or nutrition claims. No people, hands, plates, UI elements or watermarks.";
    }

    static List<String> cleanProducts(List<String> names) {
        if (names == null) return List.of();
        Set<String> unique = new LinkedHashSet<>();
        for (String raw : names) {
            if (raw == null) continue;
            String value = clean(raw, 48);
            if (value.length() >= 2) unique.add(value);
            if (unique.size() >= MAX_PRODUCTS) break;
        }
        return List.copyOf(unique);
    }

    /** Keeps prompt inputs to plain words so admin or catalogue text cannot restructure the prompt. */
    static String clean(String value, int max) {
        String plain = value.replaceAll("[^\\p{L}\\p{N} &'(),.%+-]", " ")
                .replaceAll("\\s+", " ")
                .trim();
        if (plain.length() > max) plain = plain.substring(0, max).trim();
        return plain.toLowerCase(Locale.ROOT).equals("null") ? "" : plain;
    }
}
