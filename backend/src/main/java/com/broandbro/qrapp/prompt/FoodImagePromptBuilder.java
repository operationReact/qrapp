package com.broandbro.qrapp.prompt;

import com.broandbro.qrapp.exception.InvalidPromptException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Builds appearance-first AI image prompts for menu items.
 *
 * <p>Design principles:
 * <ol>
 *   <li><b>Description</b> – highest priority; explicit visual details from the admin</li>
 *   <li><b>Dish name</b> – drives the core visual identity ("Peanut Butter Toast" → toast + spread)</li>
 *   <li><b>Category</b> – cuisine style / plating context</li>
 *   <li><b>Veg flag</b> – lowest weight; ONLY controls ingredient restrictions, never visual appearance</li>
 * </ol>
 *
 * <p>The veg flag NEVER injects visual assumptions (no green indicators, no vegetables, no greens).
 * "Peanut Butter Toast" is vegetarian but looks like toasted bread + spread, not a salad.
 */
@Component
@Slf4j
public class FoodImagePromptBuilder {

    // -------------------------------------------------------------------------
    // Blocked content
    // -------------------------------------------------------------------------

    private static final Set<String> BLOCKED_TERMS = Set.of(
            "nude", "naked", "violence", "gore", "blood", "weapon", "drug"
    );

    // -------------------------------------------------------------------------
    // Dish-type → visual appearance mapping
    // Drives what the image actually LOOKS like.
    // -------------------------------------------------------------------------

    private static final List<DishProfile> DISH_PROFILES = List.of(
        new DishProfile(Set.of("combo", "thali", "meal"), "show the named components together in their actual stated portions, distinguish each component"),
        new DishProfile(Set.of("milkshake", "milk shake", "shake", "smoothie"), "smooth creamy drink in a clear glass, natural colour of the named flavour, chilled appearance"),
        new DishProfile(Set.of("juice", "lemon soda", "butter milk", "buttermilk", "coconut water"), "refreshing drink in a clear glass, accurate natural colour and translucency, subtle condensation if chilled"),
        new DishProfile(Set.of("sandwich"), "toasted or soft bread as specified, actual filling visible at the cut edge"),
        new DishProfile(Set.of("toast"), "golden toasted bread, actual named spread or topping visible"),
        new DishProfile(Set.of("dosa"), "thin golden dosa with recognisable crisp edges, preserve the named dosa variant"),
        new DishProfile(Set.of("idli"), "soft white steamed idli, authentic texture"),
        new DishProfile(Set.of("puri", "poori", "paanipuri", "panipuri", "pani puri"), "authentic shape and crisp or puffed texture of the named Indian dish"),
        new DishProfile(Set.of("pakoda", "pakora", "bajji", "samosa", "onion rings", "veggie fingers", "potato bites"), "crisp golden exterior, recognisable shape and actual stated piece count"),
        new DishProfile(Set.of("kebab", "tikka"), "authentic shape, browned surface and texture of the named kebab or tikka"),
        new DishProfile(Set.of("fries"), "golden crisp potato fries with the stated seasoning"),
        new DishProfile(Set.of("maggi", "noodles", "ramen"), "recognisable cooked noodles with the named preparation, no invented broth"),
        new DishProfile(Set.of("pasta"), "recognisable pasta shape and sauce as specified, realistic sauce coating"),
        new DishProfile(Set.of("biryani", "rice"), "distinct cooked rice grains, authentic colour of the named preparation"),
        new DishProfile(Set.of("chapathi", "chapati", "roti", "naan", "paratha"), "authentic flatbread shape and toasted spots"),
        new DishProfile(Set.of("brownie", "chocolava", "choco lava"), "rich chocolate texture, preserve the named serving and toppings"),
        new DishProfile(Set.of("bun", "puff", "donut", "doughnut", "biscuit", "cookie", "cake", "dil kish", "dil pasand"), "recognisable bakery item with realistic crumb or flaky texture"),
        new DishProfile(Set.of("coffee", "latte", "cappuccino", "espresso", "tea", "chai"), "recognisable drink in a cup or glass, natural beverage colour"),
        new DishProfile(Set.of("oat", "oats", "oatmeal", "porridge"), "realistic creamy oats with only the stated toppings"),
        new DishProfile(Set.of("fruit bowl", "yogurt", "sprouts", "sweet corn", "salad"), "fresh natural ingredients and realistic portion, appetising colour without extra ingredients"),
        new DishProfile(Set.of("burger", "pizza", "roll", "wrap"), "recognisable shape and actual named filling or toppings"),
        new DishProfile(Set.of("curry", "gravy", "paneer", "chicken", "fish", "prawn"), "authentic preparation and texture of the named dish"),
        new DishProfile(Set.of("ice cream", "gelato", "waffle", "pancake", "egg", "omelette", "soup"), "recognisable preparation, realistic textures and stated serving")
    );

    // -------------------------------------------------------------------------
    // Public API
    // -------------------------------------------------------------------------

    public String buildFoodImagePrompt(String menuItemName, String categoryName, Boolean isVeg) {
        return buildFoodImagePrompt(menuItemName, categoryName, isVeg, null, null);
    }

    public String buildFoodImagePrompt(String menuItemName, String categoryName, Boolean isVeg,
                                       String description) {
        return buildFoodImagePrompt(menuItemName, categoryName, isVeg, description, null);
    }

    /**
     * Main prompt builder.
     *
     * <p>Priority order:
     * <ol>
     *   <li>Description visual keywords (highest)</li>
     *   <li>Dish-name appearance profile</li>
     *   <li>Category / cuisine style</li>
     *   <li>Ingredient restriction from veg flag (lowest — NEVER visual)</li>
     *   <li>Admin additional hint (inserted just before style qualifiers)</li>
     * </ol>
     */
    public String buildFoodImagePrompt(String menuItemName, String categoryName, Boolean isVeg,
                                       String description, String additionalPrompt) {
        validateInputs(menuItemName, categoryName);

        String nameLower = menuItemName.toLowerCase(Locale.ROOT);
        String category = cleanContext(categoryName, 200);
        String details = cleanContext(description, 1200);
        String hint = cleanContext(additionalPrompt, 500);
        String categoryLower = category.toLowerCase(Locale.ROOT);
        boolean packaged = categoryLower.contains("packaged") || categoryLower.contains("mrp")
                || categoryLower.contains("retail") || nameLower.matches(".*\\b(oreo|coca-cola|coca cola|pepsi|sprite|fanta)\\b.*");
        StringBuilder prompt = new StringBuilder("Bro & Bro food photography V2. ");
        prompt.append("Subject: ").append(menuItemName.trim()).append(". ");
        if (!category.isBlank()) prompt.append("Menu category: ").append(category).append(". ");
        if (!details.isBlank()) prompt.append("Actual item description (preserve quantities, ingredients and exclusions): ").append(details).append(". ");
        if (packaged) {
            prompt.append("Single packaged product of the named brand, flavour and stated size, front-facing studio composition. ")
                    .append("Do not invent barcodes, pricing, regulatory marks or package details. Treat as illustrative until the admin verifies it against the real package. ");
        } else {
            String appearance = resolveDishAppearance(nameLower);
            if (!appearance.isBlank()) prompt.append("Visual cue, only when consistent with the item description: ").append(appearance).append(". ");
            String style = buildCuisineStyle(category);
            if (!style.isBlank()) prompt.append("Presentation context: ").append(style).append(". ");
            if (Boolean.TRUE.equals(isVeg)) prompt.append("Vegetarian ingredients only; no meat, fish or eggs; do not add vegetables as decoration. ");
            prompt.append("Show the actual menu portion, not an oversized serving. Do not add unlisted sides, ingredients, toppings or garnish. ");
        }
        if (!hint.isBlank()) prompt.append("Admin styling preference, only if consistent with the actual item and bright photography: ").append(hint).append(". ");
        prompt.append("Premium realistic food-commerce photography. Bright soft natural daylight, warm ivory or light neutral background, ")
                .append("gentle shadows, fresh appetising natural colours, crisp realistic textures, balanced contrast. ")
                .append("Simple authentic cafe tableware where applicable, one clear subject, centered square composition with safe crop margins. ")
                .append("Avoid dim or dark backgrounds, heavy shadows, grey colour grading, excessive saturation, plastic shine, ")
                .append("unrealistic portions, decorative clutter, hands, watermarks and promotional text. ");
        return prompt.toString();
    }

    private String cleanContext(String value, int limit) {
        if (value == null) return "";
        String cleaned = value.replaceAll("[\\p{Cntrl}&&[^\\n\\t]]", " ").trim();
        return cleaned.substring(0, Math.min(limit, cleaned.length()));
    }

    public String buildFoodImagePrompt(String menuItemName, String categoryName) {
        return buildFoodImagePrompt(menuItemName, categoryName, null, null, null);
    }

    public String computePromptHash(String prompt) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashBytes = digest.digest(prompt.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashBytes);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 not available", e);
        }
    }

    // -------------------------------------------------------------------------
    // Private helpers
    // -------------------------------------------------------------------------

    /**
     * Returns a visual appearance description based on the dish name.
     * Falls back to empty string if no profile matches (category or name will cover it).
     */
    private String resolveDishAppearance(String nameLower) {
        for (DishProfile profile : DISH_PROFILES) {
            for (String keyword : profile.keywords()) {
                if (Pattern.compile("(?<![\\p{L}\\p{N}])" + Pattern.quote(keyword) + "(?![\\p{L}\\p{N}])").matcher(nameLower).find()) return profile.appearance();
            }
        }
        return "";
    }

    /**
     * Returns cuisine / plating style context from category.
     * Focuses on presentation style, NOT dietary classification.
     */
    private String buildCuisineStyle(String categoryName) {
        if (categoryName == null || categoryName.isBlank()) return "";

        return switch (categoryName.toLowerCase().trim()) {
            case "burgers", "burger"           -> "American diner style plating";
            case "pizza", "pizzas"             -> "Italian trattoria presentation";
            case "biryani", "rice dishes"      -> "South Asian dum-style serving, copper vessel";
            case "chinese", "noodles"          -> "East Asian bowl presentation";
            case "north indian", "curry"       -> "North Indian dhaba plating, iron kadai";
            case "south indian", "dosa corner"                -> "South Indian banana leaf or steel plate";
            case "desserts", "sweets"          -> "patisserie-style dessert plating";
            case "ice cream", "gelato"         -> "creamery-style serving";
            case "beverages", "drinks", "milk shakes"         -> "café-style beverage presentation";
            case "juices", "fresh juices"                      -> "fresh juice bar presentation";
            case "sandwiches", "wraps"         -> "deli-style plating on wooden board";
            case "starters", "appetizers"      -> "tapas-style starter plating";
            case "breakfast", "breakfast specials"                   -> "breakfast café plating, morning light";
            case "snacks", "street food", "evening quick snack bites", "evening snacks"       -> "street food rustic serving, paper or cane basket";
            case "lunch meals", "combos" -> "authentic Indian cafe meal presentation";
            case "maggi corner" -> "casual Indian cafe noodle presentation";
            case "fresh & healthy bowls" -> "fresh simple bowl presentation";
            case "pasta"                       -> "Italian ristorante pasta presentation";
            default                            -> categoryName + " style presentation";
        };
    }

    private void validateInputs(String menuItemName, String categoryName) {
        if (menuItemName == null || menuItemName.isBlank()) {
            throw new InvalidPromptException("Menu item name must not be blank");
        }
        if (menuItemName.length() > 200) {
            throw new InvalidPromptException("Menu item name is too long (max 200 characters)");
        }
        String combined = (menuItemName + " " + (categoryName != null ? categoryName : "")).toLowerCase();
        for (String blocked : BLOCKED_TERMS) {
            if (Pattern.compile("\\b" + Pattern.quote(blocked) + "\\b").matcher(combined).find()) {
                throw new InvalidPromptException("Menu item name or category contains disallowed content");
            }
        }
    }

    // -------------------------------------------------------------------------
    // Inner record
    // -------------------------------------------------------------------------

    private record DishProfile(Set<String> keywords, String appearance) {}
}
