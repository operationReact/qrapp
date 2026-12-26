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
        new DishProfile(Set.of("combo", "thali"), "show the named components together in their actual stated portions, distinguish each component"),
        new DishProfile(Set.of("puri bhaji", "poori bhaji"), "authentic puffed golden puri with the named bhaji, visibly airy crisp surface and realistic curry texture"),
        new DishProfile(Set.of("peanut butter toast"), "golden toasted bread with the named peanut butter spread, visible toasted crumb and creamy spread texture"),
        new DishProfile(Set.of("milkshake", "milk shake", "shake", "smoothie"), "smooth creamy drink in a clear glass, natural colour of the named flavour, chilled appearance"),
        new DishProfile(Set.of("juice", "lemon soda", "butter milk", "buttermilk", "coconut water"), "refreshing drink in a clear glass, accurate natural colour and translucency, subtle condensation if chilled"),
        new DishProfile(Set.of("sandwich"), "toasted or soft bread as specified, actual filling visible at the cut edge"),
        new DishProfile(Set.of("toast"), "golden toasted bread, actual named spread or topping visible"),
        new DishProfile(Set.of("dosa"), "thin golden dosa with recognisable crisp edges, preserve the named dosa variant"),
        new DishProfile(Set.of("uthappam", "uttapam", "utappam", "oothappam"), "thick soft round pancake with golden edges, preserve the named topping"),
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
        new DishProfile(Set.of("oat", "oats", "oatmeal", "porridge"), "realistic creamy oats in a bowl, visible cooked oat texture with only the stated toppings"),
        new DishProfile(Set.of("meal"), "show the named components together in their actual stated portions, distinguish each component"),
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
        StringBuilder prompt = new StringBuilder("Bro & Bro food photography V5 — vibrant premium mobile menu photography. ");
        prompt.append("Subject: ").append(menuItemName.trim()).append(". ");
        if (!category.isBlank()) prompt.append("Menu category: ").append(category).append(". ");
        if (!details.isBlank()) prompt.append("Actual item description (preserve quantities, ingredients and exclusions): ").append(details).append(". ");
        if (packaged) {
            prompt.append("Single packaged product of the named brand, flavour and stated size, front-facing studio composition. Keep the complete package upright and centered, with its edges and label unobstructed. Never depict it as a plated dish or unwrapped serving. ")
                    .append("Do not invent barcodes, pricing, regulatory marks or package details. Treat as illustrative until the admin verifies it against the real package. ");
        } else {
            String appearance = resolveDishAppearance(nameLower);
            String companions = FoodServingCompanions.forDish(nameLower, categoryLower, (details + " " + hint).toLowerCase(Locale.ROOT));
            boolean plain = companions.isBlank();
            String composition = resolveComposition(nameLower, categoryLower, plain);
            prompt.append("Camera and composition: ").append(composition).append(". ");
            if (!appearance.isBlank()) prompt.append("Visual cue, only when consistent with the item description: ").append(appearance).append(". ");
            String style = buildCuisineStyle(category);
            if (!style.isBlank()) prompt.append("Presentation context: ").append(style).append(". ");
            prompt.append("Dish-specific art direction: ").append(resolveArtDirection(nameLower, categoryLower, plain)).append(". ");
            if (Boolean.TRUE.equals(isVeg)) prompt.append("Vegetarian ingredients only; no meat, fish or eggs").append(plain ? "; do not add vegetables as decoration. " : ". ");
            prompt.append("Show the actual menu portion, not an oversized serving. ");
            if (plain) prompt.append("Do not add unlisted sides, ingredients, toppings or garnish. ");
            else prompt.append("Serving scene, required and clearly recognisable at small size: ").append(companions).append(". ")
                    .append("If the item description names its own accompaniments or excludes any of these, follow the description instead. ")
                    .append("Keep the menu item the largest and sharpest subject, with these details smaller, arranged naturally close beside it as one compact group fully inside the crop-safe area. Add nothing beyond this scene. ");
            prompt
                    .append("If the description is absent or incomplete, depict only the clearly named food and its inherent preparation; never guess separate combo components, counts, flavours or optional extras. ");
        }
        if (!hint.isBlank()) prompt.append("Admin styling preference, only if consistent with the actual item and bright photography: ").append(hint).append(". ");
        prompt.append("Premium realistic food-commerce photography for a compact mobile menu card. Square source image displayed in a landscape 1.45:1 thumbnail. ")
                .append("Keep the entire edible serving, every important component and any glass or package rim within the central 64 percent of image height and central 88 percent of width, centered vertically and horizontally; outer margins are expendable background. ")
                .append("Fill that safe area generously without oversized portions; no awkward cropping, cut-off glasses, clipped food or excessive empty space. ")
                .append(packaged
                        ? "Clean bright neutral studio lighting, accurate brand colours and realistic packaging reflections, distinct edges against an uncluttered light neutral background. Never boost or alter the package colours. "
                        : "Restaurant editorial lighting: bright, warm directional daylight with soft but defined contact shadows, natural white balance, clear midtone contrast and crisp edible textures. Preserve luminous whites, deep natural browns and the true colour of ingredients; do not bleach the food with excessive fill light. ")
                .append(packaged
                        ? "Keep the background neutral and the label legible; no culinary styling or props. "
                        : "Premium, naturally vibrant colour grading: subtly enrich existing food colours, never invent colourful ingredients. Use clean warm ivory or light sandstone, contrasting matte ceramic where appropriate, and clear separation between food, plate and background. If food is pale, use a slightly deeper neutral surface or dish for contrast, not a beige-on-beige wash. ")
                .append(packaged
                        ? "Sharp focus across the entire package. "
                        : "Make the food the visual hero, fresh and appetising, with sensory detail, believable highlights and selective depth without blurring any important component. No fake steam or artificial gloss. ")
                .append("Avoid dim or dark backgrounds, heavy shadows, grey colour grading, washed-out highlights, muddy beige cast, excessive saturation, plastic shine, unrealistic portions, decorative clutter, hands, watermarks and promotional text. ");
        return prompt.toString();
    }

    private boolean matchesAny(String text, String... terms) {
        for (String term : terms) {
            if (Pattern.compile("(?<![\\p{L}\\p{N}])" + Pattern.quote(term) + "(?![\\p{L}\\p{N}])").matcher(text).find()) return true;
        }
        return false;
    }

    /**
     * Apply a recognisable but restrained photography treatment per food type.
     * Named dish overrides category; none of these styles changes recipe or portion.
     */
    private String resolveArtDirection(String name, String category, boolean plain) {
        if (matchesAny(name, "smoothie", "milkshake", "milk shake", "shake", "juice", "lemon soda", "buttermilk", "butter milk", "lassi", "coconut water"))
            return "refreshing beverage photography, bright side or backlight through the drink when appropriate, clear glass reflections, natural flavour colour, believable condensation only if chilled" + (plain ? "; no unlisted ice, fruit or garnish" : ", juicy fresh-cut texture on the ingredients beside the glass");
        if (matchesAny(name, "coffee", "latte", "cappuccino", "espresso", "tea", "chai"))
            return "warm cafe daylight, defined cup silhouette, rich natural tea or coffee tones, believable liquid surface and highlights; no unlisted foam, ice or garnish";
        if (matchesAny(name, "brownie", "chocolava", "choco lava", "cake", "donut", "doughnut", "cookie", "ice cream", "gelato", "waffle", "pancake"))
            return "luxurious dessert photography, directional light to reveal actual crumb, creamy or chocolate textures, deep natural tones against a light clean surface; no invented toppings or sauces";
        if (matchesAny(name, "combo", "thali", "chapathi", "chapati", "roti", "naan", "paratha", "biryani", "rice", "curry", "gravy", "maggi", "noodles", "pasta"))
            return "authentic Indian cafe meal or named cuisine, appealing golden toasted surfaces where present, distinct textures and rich natural sauce colours, balanced contrast between the actual components without adding any sides";
        if (matchesAny(name, "oat", "oats", "oatmeal", "porridge", "fruit bowl", "yogurt", "sprouts", "salad", "sweet corn"))
            return "fresh clean food photography with soft directional daylight, distinct natural ingredient texture and tonal separation; preserve naturally pale food and do not embellish with colourful extras";
        if (matchesAny(name, "samosa", "pakoda", "pakora", "bajji", "fries", "puff", "kebab", "tikka", "onion rings", "burger", "wrap", "roll"))
            return "appetising snack photography, raking side light to reveal real crisp or browned texture where appropriate, richer natural golden tones, controlled highlights and no unlisted dips";
        if (matchesAny(name, "toast", "sandwich", "dosa", "uthappam", "uttapam", "utappam", "oothappam", "vada", "upma", "pongal", "idli", "puri", "poori", "omelette", "egg"))
            return "fresh breakfast cafe photography, warm morning-style directional light, authentic golden toasted or crisp edges where present, luminous natural whites and distinct texture";
        if (matchesAny(category, "beverages", "drinks", "juices", "milk shakes"))
            return "fresh beverage studio photography, accurate liquid colour, clean vessel silhouette and controlled highlights" + (plain ? "; no invented garnish" : "");
        if (matchesAny(category, "desserts", "sweets", "ice cream", "gelato", "bakery"))
            return "premium dessert editorial photography, rich natural tones and realistic texture with controlled bright highlights";
        if (matchesAny(category, "breakfast", "breakfast specials", "dosa corner"))
            return "fresh breakfast cafe photography, warm directional morning light, appetising natural tones and visible texture";
        if (matchesAny(name, "meal") || matchesAny(category, "lunch", "dinner", "meals", "combos"))
            return "premium meal photography, distinct colours and textures of the stated components, clear plate separation, no invented sides";
        if (matchesAny(category, "snacks", "evening snacks", "evening quick snack bites", "starters", "appetizers"))
            return "appetising snack photography, directional side light, visible authentic preparation texture and natural colour contrast";
        return "premium restaurant editorial photography, natural food colours, controlled highlights and appetising texture appropriate to the actual dish";
    }

    private String resolveComposition(String name, String category, boolean plain) {
        // Specific dish identity takes precedence over broad category names.
        if (matchesAny(name, "smoothie", "milkshake", "milk shake", "shake", "juice", "coffee", "tea", "chai", "buttermilk", "butter milk", "lemon soda", "lassi", "coconut water"))
            return "eye-level or slightly elevated front three-quarter view, complete upright glass or cup from rim to base, realistic beverage texture and highlights" + (plain ? ", no extra fruit, ice or garnish unless specified" : ", glass about 60 percent of the image height so the ingredients beside its base are also fully visible");
        if (matchesAny(name, "combo", "thali") || matchesAny(name, "puri bhaji", "poori bhaji"))
            return "elevated 60-degree three-quarter or overhead view with all specified components clearly separated and visible, compact balanced plate arrangement, no invented accompaniments";
        if (matchesAny(name, "toast", "sandwich", "burger", "wrap", "roll"))
            return "low 35-to-45-degree three-quarter view to reveal bread texture and named spread or filling, entire serving visible, no extra sides";
        if (matchesAny(name, "oat", "oats", "oatmeal", "porridge", "salad", "fruit bowl", "rice", "biryani", "maggi", "noodles", "pasta", "soup", "curry"))
            return "elevated 45-to-60-degree view, visible food surface and bowl contents, realistic texture, entire portion within the crop-safe area";
        if (matchesAny(name, "puri", "poori", "dosa", "uthappam", "uttapam", "utappam", "oothappam", "vada", "idli", "chapathi", "chapati", "roti", "naan", "paratha", "samosa", "pakora", "pakoda", "fries", "puff", "kebab", "tikka"))
            return "three-quarter view with distinct shapes and authentic freshly cooked texture, keep every named piece visible" + (plain ? ", no extra dip or sides" : "");
        if (matchesAny(category, "beverages", "drinks", "juices", "milk shakes"))
            return "slightly elevated front three-quarter view, complete serving vessel visible, authentic liquid colour and texture";
        if (matchesAny(category, "lunch", "combos", "meals"))
            return "elevated three-quarter view, compact balanced arrangement of only the specified serving components";
        return "natural three-quarter view suited to the food, clear silhouette, realistic textures and centered full serving";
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
