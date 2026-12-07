package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.entity.MenuItem;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Versioned, deterministic food-family knowledge. No ingredient, allergy, or
 * dietary facts are inferred from names. Unknown products require an explicit
 * or approved learned pairing. A relationship is directed and reusable across
 * the entire menu, not a rule for one product ID.
 */
public final class FoodRelationshipPolicy {
    private FoodRelationshipPolicy() {}
    public enum Family {
        BIRYANI("PRIMARY"), RICE_MEAL("PRIMARY"), BURGER("PRIMARY"), SANDWICH("PRIMARY"),
        PIZZA("PRIMARY"), DOSA_IDLI("PRIMARY"), CHAPATI("PRIMARY"), CURRY("ACCOMPANIMENT"),
        RAITA("ACCOMPANIMENT"), CHUTNEY("ACCOMPANIMENT"), SAMBAR("ACCOMPANIMENT"),
        FRIES("ACCOMPANIMENT"), PAPAD("ACCOMPANIMENT"), TEA("DRINK"), COFFEE("DRINK"),
        COOL_DRINK("DRINK"), LASSI("DRINK"), SNACK("SNACK"), BAKERY("SNACK"),
        DESSERT("DESSERT"), UNKNOWN("UNKNOWN");
        private final String role;
        Family(String role) { this.role=role; }
        public String role() { return role; }
    }
    public record Relationship(Family from, Family to, int strength, String reason) {}
    private record Matcher(Family family, Pattern pattern) {}
    private static Matcher m(Family family,String regex) {
        return new Matcher(family,Pattern.compile("\\b(?:"+regex+")\\b",Pattern.CASE_INSENSITIVE));
    }
    private static final List<Matcher> MATCHERS=List.of(
        m(Family.RAITA,"raita|curd|plain yogurt|plain yoghurt"),
        m(Family.CHUTNEY,"chutney"),
        m(Family.SAMBAR,"sambar|sambhar"),
        m(Family.FRIES,"fries|french fry|potato wedges"),
        m(Family.PAPAD,"papad|papadam|papadum"),
        m(Family.LASSI,"lassi|buttermilk|chaas"),
        m(Family.BIRYANI,"biryani|biriyani|briyani"),
        m(Family.BURGER,"burgers?"),
        m(Family.SANDWICH,"sandwich(?:es)?|grilled toast"),
        m(Family.PIZZA,"pizza"),
        m(Family.DOSA_IDLI,"dosas?|idlis?|uttapam|uthappam"),
        m(Family.CHAPATI,"chapati|chapathi|roti|naan|paratha|parotta"),
        m(Family.CURRY,"curry|dal|dhal|paneer gravy|chole"),
        m(Family.RICE_MEAL,"fried rice|jeera rice|rice bowl|pulao|pulav"),
        m(Family.DESSERT,"ice cream|gulab jamun|rasgulla|kheer|halwa|brownie|dessert"),
        m(Family.TEA,"tea|chai"),
        m(Family.COFFEE,"coffee|cappuccino|latte|espresso"),
        m(Family.COOL_DRINK,"lemon soda|lime soda|lemonade|cola|coke|coca[ -]cola|pepsi|sprite|cold drink|soft drink|water"),
        m(Family.SNACK,"samosas?|pakod[ae]s?|pakoras?|bajjis?|onion rings|kachori|cutlets?|pani ?puri|paanipuri"),
        m(Family.BAKERY,"biscuits?|cookies?|cream bun|dil pasand|dil kish|muffins?|croissants?")
    );
    private static Relationship r(Family a,Family b,int strength,String reason){return new Relationship(a,b,strength,reason);}
    private static final List<Relationship> RELATIONSHIPS=List.of(
        r(Family.BIRYANI,Family.RAITA,65,"A classic biryani accompaniment"),
        r(Family.BIRYANI,Family.LASSI,54,"A refreshing accompaniment to biryani"),
        r(Family.BIRYANI,Family.COOL_DRINK,48,"A refreshing drink with biryani"),
        r(Family.RICE_MEAL,Family.RAITA,55,"A complementary side for a rice meal"),
        r(Family.RICE_MEAL,Family.PAPAD,54,"A crisp accompaniment to a rice meal"),
        r(Family.BURGER,Family.FRIES,65,"A classic burger side"),
        r(Family.BURGER,Family.COOL_DRINK,58,"A refreshing drink with a burger"),
        r(Family.SANDWICH,Family.FRIES,55,"A complementary sandwich side"),
        r(Family.SANDWICH,Family.COOL_DRINK,52,"A refreshing drink with a sandwich"),
        r(Family.PIZZA,Family.COOL_DRINK,58,"A refreshing drink with pizza"),
        r(Family.DOSA_IDLI,Family.CHUTNEY,65,"A traditional breakfast accompaniment"),
        r(Family.DOSA_IDLI,Family.SAMBAR,64,"A traditional breakfast accompaniment"),
        r(Family.CHAPATI,Family.CURRY,65,"A complementary curry for flatbread"),
        r(Family.TEA,Family.SNACK,62,"A savoury snack for your tea break"),
        r(Family.TEA,Family.BAKERY,57,"A bakery pairing for your tea break"),
        r(Family.COFFEE,Family.BAKERY,62,"A bakery pairing with coffee"),
        r(Family.SNACK,Family.TEA,57,"A warm drink with your snack"),
        r(Family.SNACK,Family.COOL_DRINK,51,"A refreshing drink with your snack"),
        r(Family.BAKERY,Family.COFFEE,58,"A coffee pairing with bakery items"),
        r(Family.BAKERY,Family.TEA,54,"A tea pairing with bakery items")
    );
    public static Family family(MenuItem item) {
        if(item==null || item.getName()==null || RecommendationEngineService.isCombo(item))return Family.UNKNOWN;
        String name=item.getName().toLowerCase(Locale.ROOT);
        // Multi-component names are not reliable evidence for a single component.
        if(name.contains(" + ") || name.contains(" with ") || name.contains(" & "))return Family.UNKNOWN;
        return MATCHERS.stream().filter(m->m.pattern().matcher(name).find())
                .map(Matcher::family).findFirst().orElse(Family.UNKNOWN);
    }
    public static Optional<Relationship> relationship(Family from,Family to) {
        if(from==Family.UNKNOWN||to==Family.UNKNOWN||from==to)return Optional.empty();
        return RELATIONSHIPS.stream().filter(r->r.from()==from&&r.to()==to).findFirst();
    }
    public static List<Relationship> relationships(){return RELATIONSHIPS;}
    public static boolean compatible(Family from,Family to) {
        return from==Family.UNKNOWN || to==Family.UNKNOWN || from!=to;
    }
}
