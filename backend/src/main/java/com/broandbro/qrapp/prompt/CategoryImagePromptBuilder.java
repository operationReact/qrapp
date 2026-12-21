package com.broandbro.qrapp.prompt;

import com.broandbro.qrapp.exception.InvalidPromptException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Dedicated CATEGORY image profile: a bright top-down spread of several different items on the
 * category's own pastel colour, readable as a 56-72px circular/square tile and clearly different
 * from single-dish menu photos. Intentionally independent from
 * {@link FoodImagePromptBuilder} (menu items) and {@link CampaignImagePromptBuilder}, whose
 * darker, cinematic art direction must not leak into category tiles.
 */
@Component
@Slf4j
public class CategoryImagePromptBuilder {

    /** Square output; categories are rendered as small circular/square thumbnails. */
    public static final String CATEGORY_IMAGE_SIZE = "1024x1024";

    private static final Set<String> BLOCKED_TERMS = Set.of(
            "nude", "naked", "violence", "gore", "blood", "weapon", "drug",
            "typography", "logo", "watermark", "interface", "button", "label", "price", "rupees"
    );
    private static final Pattern BLOCKED = Pattern.compile(
            "\\b(" + String.join("|", BLOCKED_TERMS) + ")\\b", Pattern.CASE_INSENSITIVE);

    /**
     * Keyword (matched against the lower-cased category name) -> what the SPREAD shows.
     * Each cue names several different items so the image reads as a menu section, not one dish.
     * Order matters: the first keyword found wins.
     */
    private static final Map<String, String> CUES = new LinkedHashMap<>();
    /** Keyword -> soft seamless backdrop colour, so every category has its own recognisable colour. */
    private static final Map<String, String> BACKDROPS = new LinkedHashMap<>();
    /** Fallback backdrops, picked from the category name so the same category always gets the same colour. */
    private static final String[] PALETTE = {
            "soft peach", "pale butter yellow", "soft mint green", "light sky blue",
            "soft blush pink", "pale lavender", "light apricot", "soft sage green"
    };

    static {
        CUES.put("biryani", "two or three different biryanis in small handis and plates, saffron-orange and white rice grains, fried onions, mint and coriander, with a small bowl of raita");
        CUES.put("coffee", "three different coffees: a cappuccino with foam and latte art, South Indian filter coffee in a steel tumbler and dabara, and a tall cold coffee, with a few coffee beans");
        CUES.put("hot milk", "two or three cups of warm creamy milk drinks such as plain milk, golden turmeric milk and almond badam milk, with a few almonds and saffron strands");
        CUES.put("milk shake", "three tall milkshakes in different flavours and colours, chocolate brown, strawberry pink and mango yellow, with matching fruit or chocolate pieces beside them");
        CUES.put("milkshake", "three tall milkshakes in different flavours and colours, chocolate brown, strawberry pink and mango yellow, with matching fruit or chocolate pieces beside them");
        CUES.put("milk", "two or three glasses of creamy milk drinks in different shades with almonds and saffron beside them");
        CUES.put("tea", "three different teas: masala chai in a small glass, green tea with mint leaves and a lemon tea, with a few loose tea leaves");
        CUES.put("healthy bowl", "three or four different fresh bowls: fruit, sprouts salad and a grain bowl, each with distinct colours");
        CUES.put("health", "a few different light healthy foods and drinks in fresh greens and bright fruit colours, with lemon and mint");
        CUES.put("juice", "three or four glasses of different fresh juices in distinct colours, orange, watermelon red, green and yellow, with a few whole and halved fruits between them");
        CUES.put("shake", "three tall shakes in different flavours and colours with toppings");
        CUES.put("smoothie", "three smoothies in different vivid colours with fresh fruit pieces between them");
        CUES.put("beverage", "an assortment of four different drinks, a fresh juice, a milkshake, a cold coffee and a soft drink in a glass, each a different colour");
        CUES.put("drink", "an assortment of four different drinks in glasses, each a different colour");
        CUES.put("burger", "two or three different burgers, veg and paneer or chicken, with a few fries");
        CUES.put("pizza", "a few pizza slices with different toppings on small boards, bubbling cheese, tomato and basil");
        CUES.put("pasta", "two or three small bowls of different pastas, red sauce penne, white sauce and pesto, with basil and parmesan");
        CUES.put("maggi", "two or three bowls of different Maggi-style noodle preparations, plain masala, vegetable and cheese, with realistic noodle textures");
        CUES.put("noodle", "two or three bowls of different noodle dishes with colourful vegetables and spring onion");
        CUES.put("chinese", "a few different Indo-Chinese dishes in bowls: noodles, fried rice and a saucy gravy, with spring onion");
        CUES.put("lunch", "an Indian lunch spread: a small thali, a bowl of dal, rice, folded chapatis and a sabzi, arranged as separate dishes");
        CUES.put("meal", "an Indian meal spread: a small thali, a bowl of dal, rice, folded chapatis and a sabzi, arranged as separate dishes");
        CUES.put("thali", "two small thalis seen from above with different katoris of dal, sabzi, rice, chapati and sweet");
        CUES.put("biscuit", "an assortment of different biscuits and cookies in small stacks, plain, cream-filled and chocolate, without invented branding");
        CUES.put("packaged", "an assortment of sealed snack packets and bottles in different colours, with no readable branding or text");
        CUES.put("dosa", "a South Indian spread: a rolled crispy dosa, a folded masala dosa and an uttapam, with small bowls of white coconut chutney, red chutney and orange sambar");
        CUES.put("south indian", "a South Indian spread: dosa, soft white idlis, a vada and a bowl of upma, with coconut chutney and orange sambar");
        CUES.put("idli", "soft white idlis, a vada and a small bowl of orange sambar with white coconut chutney");
        CUES.put("sandwich", "three different sandwiches cut in halves showing different fillings, grilled veg, paneer and cheese corn");
        CUES.put("roll", "three different wraps and rolls cut in half showing different colourful fillings");
        CUES.put("wrap", "three different wraps cut in half showing different colourful fillings");
        CUES.put("dessert", "an assortment of different desserts: a brownie, a small cup of ice cream and a slice of cake, each with distinct colours");
        CUES.put("sweet", "an assortment of different Indian sweets: gulab jamun, kaju katli, laddoos and jalebi, in warm golden and saffron tones");
        CUES.put("ice cream", "three different ice cream scoops and a cone in distinct flavour colours");
        CUES.put("cake", "a few different cake slices and pastries in distinct flavours");
        CUES.put("snack", "an assortment of different Indian snacks: samosas, a few pakoras, a vada pav and a spring roll, with small bowls of green and red chutney");
        CUES.put("starter", "an assortment of different crispy starters with small bowls of dips and lemon wedges");
        CUES.put("breakfast", "an Indian breakfast spread of different dishes: poha, idli, a paratha and a cup of chai, arranged as separate plates");
        CUES.put("combo", "a combo spread: one main dish, a side, a drink and a small dessert arranged together as one set");
        CUES.put("curry", "two or three bowls of different curries, a red gravy, a yellow dal and a green palak, with naan");
        CUES.put("north indian", "a North Indian spread: two different curries, dal makhani, naan and jeera rice in separate bowls");
        CUES.put("rice", "two or three bowls of different rice dishes, jeera rice, fried rice and a pulao");
        CUES.put("salad", "three bowls of different salads with distinct green, red and orange ingredients");
        CUES.put("soup", "two or three bowls of different soups in distinct colours, tomato, sweet corn and a green soup");
        CUES.put("fries", "a few portions of different fries, salted, peri-peri and loaded, with dips");

        BACKDROPS.put("juice", "light sunny orange");
        BACKDROPS.put("beverage", "light sky blue");
        BACKDROPS.put("drink", "light sky blue");
        BACKDROPS.put("shake", "soft blush pink");
        BACKDROPS.put("smoothie", "soft blush pink");
        BACKDROPS.put("coffee", "warm light beige");
        BACKDROPS.put("tea", "soft sage green");
        BACKDROPS.put("milk", "pale cream");
        BACKDROPS.put("health", "soft mint green");
        BACKDROPS.put("salad", "soft mint green");
        BACKDROPS.put("breakfast", "pale butter yellow");
        BACKDROPS.put("dosa", "pale butter yellow");
        BACKDROPS.put("south indian", "pale butter yellow");
        BACKDROPS.put("idli", "pale butter yellow");
        BACKDROPS.put("lunch", "light terracotta peach");
        BACKDROPS.put("meal", "light terracotta peach");
        BACKDROPS.put("thali", "light terracotta peach");
        BACKDROPS.put("biryani", "light terracotta peach");
        BACKDROPS.put("curry", "light terracotta peach");
        BACKDROPS.put("snack", "light apricot");
        BACKDROPS.put("starter", "light apricot");
        BACKDROPS.put("sandwich", "soft pistachio green");
        BACKDROPS.put("maggi", "pale lemon yellow");
        BACKDROPS.put("noodle", "pale lemon yellow");
        BACKDROPS.put("pasta", "soft tomato blush");
        BACKDROPS.put("pizza", "soft tomato blush");
        BACKDROPS.put("dessert", "pale lavender");
        BACKDROPS.put("sweet", "pale lavender");
        BACKDROPS.put("cake", "pale lavender");
        BACKDROPS.put("ice cream", "pale lavender");
        BACKDROPS.put("biscuit", "warm light beige");
        BACKDROPS.put("packaged", "light sky blue");
        BACKDROPS.put("combo", "soft coral");
    }

    /** Distinct retail category art: an illustrative packaged assortment, not a dish photo. */
    public String buildRetailCategoryImagePrompt(String categoryName, String description, String creativeDirection) {
        validateInputs(categoryName);
        String name = categoryName.trim();
        String lower = name.toLowerCase(Locale.ROOT);
        String cue = lower.matches(".*(biscuit|cookie|cracker|wafer).*")
                ? "two upright generic wrapped biscuit packs, one horizontally placed pack and two crisp biscuits in front; warm apricot and butter-yellow studio colour"
                : lower.matches(".*(drink|beverage|water|juice|soda).*")
                ? "a generic chilled aluminium can and sealed bottle at contrasting heights, realistic condensation, subtle cool aqua and citrus studio colour"
                : lower.matches(".*(chip|crisp|snack|namkeen).*")
                ? "two generic sealed snack pouches with a few representative crisps or packaged snack pieces; vivid coral or golden studio colour"
                : lower.matches(".*(chocolate|candy|sweet|confection).*")
                ? "two generic wrapped confectionery packs with a small representative piece; rich raspberry and cream studio colour"
                : "two or three recognisable generic sealed retail packages appropriate to the category, using a coordinated bright accent colour";
        String context = description == null || description.isBlank() ? "" : " Category context: " + description.trim() + ".";
        String direction = creativeDirection == null || creativeDirection.isBlank() ? "" :
                " Optional styling preference, only if compatible with the retail brief: " + creativeDirection.trim() + ".";
        return "Premium commercial 3D packaged-product still life for an Indian grab-and-go shop. Category: " + name + ". " +
                cue + "." + context + direction +
                " Stage a tiny sculptural retail display on a low tonal plinth, with softly rounded geometry, " +
                "realistic packaging materials, clean dimensional rim lighting, subtle contact shadows and a seamless colourful pastel studio backdrop. " +
                "Bright sophisticated colour, true-to-life texture, high contrast silhouette and intentional negative space. " +
                "Square 1:1 composition, centred ensemble entirely within the middle 78 percent, especially legible at 48 to 80 pixel thumbnails. " +
                "Use illustrative unbranded packages only; do not imitate logos, trademarks or specific products, assert availability, " +
                "invent flavours or dietary claims, or print any words, prices, numbers or typography. No people, hands, UI, " +
                "watermarks, clutter, dark backgrounds, prepared meal plates or bowls. The artwork represents the category, not a particular SKU.";
    }

    /**
     * Builds a CATEGORY COVER prompt: a top-down spread of several different items on the
     * category's own pastel colour. Dish photos are single close-ups on neutral backgrounds,
     * so category tiles stay visibly different from them.
     *
     * @param categoryName      category name, e.g. "Biryani", "Hot Milk"
     * @param description       optional category description for visual hints
     * @param creativeDirection optional admin hint; cannot re-introduce dark styling
     * @param dishNames         optional real dish names from the category (only the first 5 are used)
     */
    public String buildCategoryFoodImagePrompt(String categoryName, String description, String creativeDirection, List<String> dishNames) {
        validateInputs(categoryName);
        String name = categoryName.trim();
        List<String> dishes = cleanDishNames(dishNames);

        StringBuilder p = new StringBuilder();
        p.append("Category cover image for the \"").append(name).append("\" section of an Indian food delivery app. ");
        p.append("This is a menu category tile, not a photo of a single dish: it must show the variety of the whole section. ");
        p.append("Top-down flat-lay of a small curated spread of 3 to 5 clearly different items");
        String cue = resolve(CUES, name);
        if (cue != null) {
            p.append(": ").append(cue);
        }
        p.append(". ");
        if (!dishes.isEmpty()) {
            p.append("Base the items on these real dishes from this section: ").append(String.join(", ", dishes)).append(". ");
        }
        if (description != null && !description.isBlank()) {
            p.append("Context: ").append(description.trim()).append(". ");
        }

        p.append("Each item must look different in shape and colour from the others. ");
        p.append("Arrange them in a loose, balanced cluster with even spacing, all fully inside the frame, ");
        p.append("together filling about 70-85% of the square. Items are large and bold enough to read at 56-72px; no tiny garnish clutter. ");
        p.append("Background: one seamless solid ").append(backdropFor(name))
                .append(" colour filling the whole frame, a flat matte studio backdrop with no table, tablecloth, wood or texture. ");
        p.append("Bright high-key lighting, soft diffused daylight and soft short shadows directly under each item. ");
        p.append("Vibrant, appetizing, natural food colours with realistic textures; medium-high saturation. ");
        p.append("Do not invent dietary attributes; respect the category description. ");
        p.append("Clean, modern, premium food-commerce category art. ");

        if (creativeDirection != null && !creativeDirection.isBlank()) {
            p.append("Additional direction (keep the bright high-key style and the spread layout): ")
                    .append(creativeDirection.trim()).append(". ");
        }

        p.append("Avoid: one single plated dish as the only subject, a close-up of one dish, a three-quarter restaurant plating angle, ");
        p.append("white or plain grey backgrounds, dark or black backgrounds, moody or cinematic lighting, dramatic low-key photography, ");
        p.append("heavy or deep shadows, dark wooden or slate surfaces, brown or grey colour grading, ");
        p.append("dull or desaturated food, excessive contrast, shallow-depth-of-field bokeh blur, ");
        p.append("cluttered piles, overlapping items, cropped items at the edges, cutlery, napkins, ");
        p.append("text, numbers, logos, watermarks, typography, UI elements, badges, people, hands. ");
        p.append("The final image should feel fresh, colourful, premium and instantly read as a whole menu category.");

        String prompt = p.toString();
        log.debug("[CategoryPromptBuilder] Prompt for '{}': {}", name, prompt);
        return prompt;
    }

    public String buildCategoryFoodImagePrompt(String categoryName, String description, String creativeDirection) {
        return buildCategoryFoodImagePrompt(categoryName, description, creativeDirection, null);
    }

    public String buildCategoryFoodImagePrompt(String categoryName, String description) {
        return buildCategoryFoodImagePrompt(categoryName, description, null, null);
    }

    public String buildCategoryFoodImagePrompt(String categoryName) {
        return buildCategoryFoodImagePrompt(categoryName, null, null, null);
    }

    /** The category's own backdrop colour: by keyword, else a stable pick from the palette. */
    static String backdropFor(String name) {
        String colour = resolve(BACKDROPS, name);
        if (colour != null) return colour;
        int i = Math.floorMod(name.trim().toLowerCase(Locale.ROOT).hashCode(), PALETTE.length);
        return PALETTE[i];
    }

    private static String resolve(Map<String, String> map, String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        for (Map.Entry<String, String> entry : map.entrySet()) {
            if (lower.contains(entry.getKey())) {
                return entry.getValue();
            }
        }
        return null;
    }

    /** Up to 5 distinct, short, safe dish names; anything that fails the blocked-word check is skipped. */
    private static List<String> cleanDishNames(List<String> names) {
        if (names == null) return List.of();
        LinkedHashSet<String> out = new LinkedHashSet<>();
        for (String n : names) {
            if (n == null) continue;
            String t = n.replaceAll("[^\\p{L}0-9 &'()-]", " ").replaceAll("\\s+", " ").trim();
            if (t.isEmpty() || t.length() > 60 || BLOCKED.matcher(t).find()) continue;
            out.add(t);
            if (out.size() == 5) break;
        }
        return List.copyOf(out);
    }

    private void validateInputs(String categoryName) {
        if (categoryName == null || categoryName.isBlank()) {
            throw new InvalidPromptException("Category name must not be blank");
        }
        if (categoryName.length() > 200) {
            throw new InvalidPromptException("Category name is too long (max 200 characters)");
        }
        var matcher = BLOCKED.matcher(categoryName);
        if (matcher.find()) {
            throw new InvalidPromptException("Category name contains disallowed content: " + matcher.group());
        }
    }
}
