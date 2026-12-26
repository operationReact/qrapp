package com.broandbro.qrapp.prompt;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * What belongs next to a dish in its photo: the fruit a juice is pressed from, the chutneys a dosa is served with.
 *
 * <p>Only true things are shown. A drink gets the ingredient in its own name, beside the glass and never as an extra
 * topping. Combos are left alone because their components come from the description. Returns "" when nothing applies.
 */
final class FoodServingCompanions {

    private record Cue(String scene, List<String> names) {}

    private static Cue cue(String scene, String... names) { return new Cue(scene, List.of(names)); }

    /** Longer names first: a matched name is removed, so "custard apple" is not also read as "apple". */
    private static final List<Cue> FLAVOURS = List.of(
            cue("custard apple halves showing creamy white segments", "custard apple", "sitaphal", "seethaphal"),
            cue("a halved avocado with its seed", "butter fruit", "avocado"),
            cue("fresh apple halves and slices, beetroot slices and a small carrot", "abc"),
            cue("almonds, cashews, pistachios and dates", "dry fruit", "dry fruits", "dryfruit", "dryfruits"),
            cue("roasted peanuts and a small dish of peanut butter", "peanut butter"),
            cue("a few pieces each of orange, apple, grapes and pineapple", "mixed fruit", "mix fruit", "fruit punch"),
            cue("a green tender coconut cut open at the top", "tender coconut", "coconut water"),
            cue("a halved sweet lime with a pale green juicy face", "sweet lime", "mosambi", "mousambi"),
            cue("two juicy red watermelon wedges with green rind and black seeds", "watermelon", "water melon"),
            cue("a muskmelon wedge with orange flesh and netted rind, plus a few melon cubes", "muskmelon", "musk melon"),
            cue("a thick pineapple ring and golden pineapple wedges with the spiky rind and a few leaves", "pineapple", "pine apple"),
            cue("a halved papaya showing deep orange flesh and black seeds", "papaya"),
            cue("a whole red apple and two crisp apple slices", "apple"),
            cue("a ripe banana and a few banana slices", "banana"),
            cue("a ripe mango cheek cut into cubes", "mango"),
            cue("a halved orange with a juicy face and one segment", "orange"),
            cue("a halved lemon, one lemon slice and a small mint sprig", "lemon", "lime", "nimbu"),
            cue("a small bunch of fresh grapes", "grape", "grapes"),
            cue("an open pomegranate and loose ruby seeds", "pomegranate", "anar"),
            cue("whole and halved strawberries", "strawberry"),
            cue("whole and halved brown sapota", "chikoo", "chiku", "sapota"),
            cue("a halved guava", "guava"),
            cue("kiwi halves", "kiwi"),
            cue("a halved dragon fruit", "dragon fruit", "dragonfruit"),
            cue("halved fresh figs", "fig", "anjeer"),
            cue("a few soft dates", "dates", "date"),
            cue("a fresh carrot and carrot slices", "carrot"),
            cue("a halved beetroot", "beetroot"),
            cue("a small piece of fresh ginger", "ginger"),
            cue("a small bunch of fresh mint", "mint", "pudina"),
            cue("dark chocolate pieces and a little cocoa", "chocolate", "choco"),
            cue("two dark chocolate cream sandwich biscuits without any branding", "oreo"),
            cue("roasted coffee beans", "coffee"),
            cue("vanilla pods", "vanilla"),
            cue("golden butterscotch pieces", "butterscotch"),
            cue("a few almonds", "badam", "almond"),
            cue("a few pistachios", "pista", "pistachio"),
            cue("a few saffron strands in a tiny dish", "kesar", "saffron"),
            cue("fresh rose petals", "rose"),
            cue("rolled oats in a tiny dish", "oats", "oat"),
            cue("a small bowl of thick white curd, a few curry leaves and a coriander sprig", "buttermilk", "butter milk", "majjiga", "chaas"),
            cue("a small bowl of thick white curd", "lassi")
    );

    private static final String[] COLD_DRINKS = {"juice", "milkshake", "milk shake", "shake", "smoothie", "soda", "lassi",
            "buttermilk", "butter milk", "majjiga", "chaas", "coconut water", "mojito", "lemonade", "cooler"};
    private static final String[] DRINK_CATEGORIES = {"juice", "juices", "fresh juices", "milk shake", "milk shakes",
            "milkshakes", "shakes", "smoothies", "mojitos"};
    private static final String[] TIFFINS = {"dosa", "dosas", "uthappam", "uttapam", "utappam", "oothappam", "idli", "idly",
            "vada", "wada", "pesarattu", "upma", "pongal"};

    private FoodServingCompanions() {}

    /** All arguments in lower case; {@code notes} is the item description and any admin hint. */
    static String forDish(String name, String category, String notes) {
        if (has(name, "combo", "thali", "meal", "meals", "platter") || name.contains("+")) return "";
        if (has(name, COLD_DRINKS) || (has(category, DRINK_CATEGORIES) && !has(name, "tea", "chai"))) return drink(name);
        if (has(name, TIFFINS) && !has(name, "pav", "dahi", "curd") && !excludesChutney(notes))
            return "two small steel or white ceramic bowls on the same plate or right beside it, one of fresh white coconut chutney "
                    + "with a light mustard and curry leaf tempering, one of bright red tomato chutney, both creamy and freshly made";
        return "";
    }

    private static String drink(String name) {
        String rest = name;
        List<String> scenes = new ArrayList<>();
        for (Cue cue : FLAVOURS) {
            if (scenes.size() == 3) break;
            for (String flavour : cue.names()) {
                if (!has(rest, flavour)) continue;
                rest = word(flavour).matcher(rest).replaceAll(" ");
                scenes.add(cue.scene());
                break;
            }
        }
        if (scenes.isEmpty()) return "";
        return String.join(", and ", scenes) + ", fresh and freshly cut where natural, resting on the surface beside the base of the glass "
                + "so the flavour is obvious at a glance; the drink itself stays exactly as served, with nothing extra in it or on its rim";
    }

    private static boolean excludesChutney(String notes) {
        return Pattern.compile("\\b(no|without)\\s+(\\w+\\s+){0,2}chutneys?\\b").matcher(notes).find();
    }

    private static boolean has(String text, String... terms) {
        for (String term : terms) if (word(term).matcher(text).find()) return true;
        return false;
    }

    private static Pattern word(String term) {
        return Pattern.compile("(?<![\\p{L}\\p{N}])" + Pattern.quote(term) + "(?![\\p{L}\\p{N}])");
    }
}
