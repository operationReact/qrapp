package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.addon.repository.MenuItemAddonGroupRepository;
import com.broandbro.qrapp.classification.dto.ClassificationDtos.ItemClassificationResponse;
import com.broandbro.qrapp.classification.service.ClassificationService;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.MenuItemSellingPriceHistory;
import com.broandbro.qrapp.enums.ProductType;
import org.springframework.data.domain.PageRequest;
import com.broandbro.qrapp.recommendation.service.FoodRelationshipPolicy.Family;
import com.broandbro.qrapp.recommendation.dto.RecommendationDtos.*;
import com.broandbro.qrapp.recommendation.entity.RecommendationRule;
import com.broandbro.qrapp.recommendation.enums.TriggerType;
import com.broandbro.qrapp.recommendation.repository.AutoSuggestionRepository;
import com.broandbro.qrapp.repository.MenuItemSellingPriceHistoryRepository;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.service.InventoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/**
 * One conservative, explainable cart recommendation policy. An empty result is
 * intentional when the basket is complete or no relevant, orderable product fits.
 * Existing rules and approved purchase pairings are retained; no popularity-only
 * fallback or unverified discount is advertised.
 */
@Service
@RequiredArgsConstructor
public class RecommendationEngineService {
    private final RecommendationRuleService ruleSvc;
    private final RecommendationPairBlockService pairBlocks;
    private final AutoSuggestionRepository autoSuggRepo;
    private final MenuRepository menuRepo;
    private final MenuItemSellingPriceHistoryRepository priceRepo;
    private final ClassificationService classificationSvc;
    private final InventoryService inventorySvc;
    private final MenuItemAddonGroupRepository addonGroups;
    private final RecommendationPolicyService policies;
    private final ProductFamilyService families;
    private final FamilyRelationshipService relationships;

    static final int MAX_RESULTS = 2;
    static final BigDecimal BUDGET_RATIO = new BigDecimal("0.30");
    private static final int MAX_CART_IDS = 100;
    private static final int MAX_FAMILY_CATALOGUE = 500;

    record Candidate(MenuItem item, Long sourceId, String source, Long ruleId,
                     String roleOverride, double evidence) {}
    record Ranked(Candidate candidate, BigDecimal price, String role, double score) {}

    @Transactional(readOnly = true)
    public CartRecommendationResponse getCartSuggestions(CartRecommendationRequest req) {
        return getCartSuggestions(req,Instant.now());
    }

    CartRecommendationResponse getCartSuggestions(CartRecommendationRequest req,Instant now) {
        var period=MealTimeContext.at(now);
        if (req.getItemIds() == null || req.getItemIds().isEmpty()
                || req.getItemIds().size() > MAX_CART_IDS || req.getItemIds().stream().anyMatch(Objects::isNull)) return empty("EMPTY_CART");
        List<Long> ids = req.getItemIds().stream().distinct().toList();
        Long location = req.getLocationId();
        if (location == null) location = menuRepo.findLocationIdById(ids.get(0)).orElse(null);
        if (location == null) return empty("LOCATION_REQUIRED");
        final Long scope = location;
        List<MenuItem> cart = menuRepo.findByIdInAndLocationId(ids, scope);
        if (cart.size() != ids.size() || cart.stream().anyMatch(i -> !eligible(i, scope)))
            return empty("INVALID_BASKET");
        var policy = policies.mode(scope);
        if (policy == RecommendationPolicyService.Mode.OFF) return empty("RECOMMENDATIONS_DISABLED");
        if (cart.stream().filter(RecommendationEngineService::isCombo).count() >= 1)
            return empty("COMBO_BASKET");

        Map<Long, BigDecimal> cartPrices = prices(ids);
        if (ids.stream().anyMatch(id -> !positive(cartPrices.get(id)))) return empty("PRICE_UNAVAILABLE");
        BigDecimal subtotal = ids.stream().map(cartPrices::get).reduce(BigDecimal.ZERO, BigDecimal::add);
        // Unique-item live subtotal is a conservative floor for baskets with quantities.
        // Never allow a client-reported total to inflate the recommendation budget.
        if (req.getCartTotal() != null && req.getCartTotal().signum() > 0)
            subtotal = subtotal.min(req.getCartTotal());
        // Small tea/snack orders need a modest absolute allowance, not a ₹4 add-on.
        // One suggestion only below ₹100; total suggested spend never exceeds ₹30
        // for such small baskets.
        boolean smallBasket = subtotal.compareTo(BigDecimal.valueOf(100)) < 0;
        BigDecimal budget = policy.budget(subtotal);

        List<Long> categories = cart.stream().map(MenuItem::getCategory).filter(Objects::nonNull)
                .map(c -> c.getId()).distinct().toList();
        Map<Long, MenuItem> basket = cart.stream().collect(Collectors.toMap(MenuItem::getId, i -> i));
        List<Candidate> candidates = new ArrayList<>();
        for (Long id : ids) {
            for (RecommendationRule rule : ruleSvc.mealCompanions(scope, id)) {
                String role = rule.getMealRole() == null ? null : rule.getMealRole().name();
                candidates.add(new Candidate(rule.getTargetItem(), id, "MANUAL", rule.getId(),
                        "SIDE".equals(role) ? "ACCOMPANIMENT" : role, 70 + priority(rule)));
            }
        }
        for (RecommendationRuleService.RuleMatch match : ruleSvc.match(scope, ids, categories, subtotal)) {
            RecommendationRule rule = match.rule();
            Long sourceId = rule.getTriggerType() == TriggerType.ITEM_IN_CART && rule.getTriggerItem() != null
                    ? rule.getTriggerItem().getId() : rule.getTriggerType() == TriggerType.CATEGORY_IN_CART
                    && rule.getTriggerCategory() != null ? cart.stream()
                    .filter(i -> i.getCategory() != null && Objects.equals(i.getCategory().getId(), rule.getTriggerCategory().getId()))
                    .map(MenuItem::getId).findFirst().orElse(null) : null;
            boolean specific = rule.getTriggerType() == TriggerType.ITEM_IN_CART;
            candidates.add(new Candidate(match.target(), sourceId, specific ? "MANUAL" : "UPSELL",
                    rule.getId(), null, (specific ? 65 : 30) + priority(rule)));
        }
        for (var pair : autoSuggRepo.findAcceptedByItemIds(ids)) {
            if (pair.getItemA() == null || !basket.containsKey(pair.getItemA().getId())) continue;
            double confidence = pair.getConfidence() == null ? 0 : pair.getConfidence().doubleValue();
            if (confidence < 0.25 || pair.getCoCount() == null || pair.getCoCount() < 5) continue;
            candidates.add(new Candidate(pair.getItemB(), pair.getItemA().getId(), "AUTO", null,
                    null, 35 + 35 * Math.min(1, confidence)));
        }
        // Reusable semantic evidence works even with zero manual rules or sales.
        Map<Long,Family> familyOverrides = families.overrides(scope);
        Map<Long, Family> basketFamilies = cart.stream().collect(Collectors.toMap(
                MenuItem::getId, i -> ProductFamilyService.resolve(i,familyOverrides)));
        Set<Family> presentFamilies = new HashSet<>(basketFamilies.values());
        var relationshipOverrides = relationships.overrides(scope);
        if (presentFamilies.stream().anyMatch(f -> f != Family.UNKNOWN)) {
            for (MenuItem target : menuRepo.findVisibleByLocationAndProductType(
                    scope, ProductType.PREPARED_FOOD, PageRequest.of(0, MAX_FAMILY_CATALOGUE))) {
                if (!eligible(target, scope) || basket.containsKey(target.getId())) continue;
                Family targetFamily = ProductFamilyService.resolve(target,familyOverrides);
                if (presentFamilies.contains(targetFamily)) continue;
                for (MenuItem source : cart) {
                    var relationship = FamilyRelationshipService.relationship(basketFamilies.get(source.getId()), targetFamily,relationshipOverrides);
                    relationship.ifPresent(rel -> candidates.add(new Candidate(target, source.getId(),
                            "FAMILY", null, targetFamily.role(), rel.strength())));
                }
            }
        }
        Set<Long> blockedTargets = autoSuggRepo.findRejectedByItemIds(ids, scope).stream()
                .map(a -> a.getItemB().getId()).collect(Collectors.toSet());
        blockedTargets.addAll(pairBlocks.blockedTargets(scope,ids));
        Set<Long> customizable = new HashSet<>(addonGroups.findMenuItemIdsWithActiveAddons(scope));
        boolean vegBasket = cart.stream().allMatch(i -> Boolean.TRUE.equals(i.getIsVeg()));
        candidates.removeIf(c -> !eligible(c.item(), scope) || basket.containsKey(c.item().getId())
                || blockedTargets.contains(c.item().getId())
                || presentFamilies.stream().anyMatch(f -> FamilyRelationshipService.blocked(f,ProductFamilyService.resolve(c.item(),familyOverrides),relationshipOverrides))
                || customizable.contains(c.item().getId()) || isCombo(c.item()) || (vegBasket && !Boolean.TRUE.equals(c.item().getIsVeg())));
        if (candidates.isEmpty()) return empty("NO_RELEVANT_PAIRING");
        Map<Long, MenuItem> targets = candidates.stream().map(Candidate::item)
                .collect(Collectors.toMap(MenuItem::getId, i -> i, (a,b) -> a));
        Map<Long, InventoryService.MenuItemAvailability> availability = inventorySvc.getAvailability(new ArrayList<>(targets.values()));
        Map<Long, BigDecimal> prices = prices(new ArrayList<>(targets.keySet()));
        List<Long> classificationIds = new ArrayList<>(ids);
        classificationIds.addAll(targets.keySet());
        Map<Long, ItemClassificationResponse> classes = classificationSvc.getItemClassificationBatch(classificationIds, scope);
        Set<String> present = cart.stream().map(i -> role(i, classes.get(i.getId()),familyOverrides)).collect(Collectors.toSet());

        if (present.containsAll(Set.of("PRIMARY", "ACCOMPANIMENT", "DRINK"))) return empty("COMPLETE_MEAL");
        List<Ranked> ranked = new ArrayList<>();
        for (Candidate c : candidates) {
            Long id = c.item().getId();
            BigDecimal price = prices.get(id);
            var stock = availability.get(id);
            if (stock == null || !stock.orderable() || !positive(price) || price.compareTo(budget) > 0) continue;
            String role = c.roleOverride() != null ? c.roleOverride() : role(c.item(), classes.get(id),familyOverrides);
            Family candidateFamily = ProductFamilyService.resolve(c.item(),familyOverrides);
            if (candidateFamily != Family.UNKNOWN && presentFamilies.contains(candidateFamily)) continue;
            if (!"UNKNOWN".equals(role) && present.contains(role)) continue;
            // Even a rule override cannot turn a known drink into a missing side.
            if (candidateFamily != Family.UNKNOWN && present.contains(candidateFamily.role())) continue;
            // Weak category/value triggers need a known complementary role.
            if ("UPSELL".equals(c.source()) && (!Set.of("DRINK","ACCOMPANIMENT","DESSERT","SNACK").contains(role)
                    || present.stream().allMatch("UNKNOWN"::equals))) continue;
            // Do not offer an extra main when a main already exists, even for an explicitly learned pair.
            if ("PRIMARY".equals(role) && present.contains("PRIMARY")) continue;
            ItemClassificationResponse source = c.sourceId() == null ? null : classes.get(c.sourceId());
            ItemClassificationResponse target = classes.get(id);
            double fit = compatibility(source, target);
            if (fit < 0) continue;
            double score = c.evidence() + fit + MealTimeContext.score(period,target,candidateFamily) + ("UNKNOWN".equals(role) ? 0 : 15)
                    + 10 * (1 - price.divide(budget, 4, java.math.RoundingMode.HALF_UP).doubleValue());
            ranked.add(new Ranked(c, price, role, score));
        }
        ranked.sort(Comparator.comparingDouble(Ranked::score).reversed()
                .thenComparing(r -> r.candidate().item().getId()));
        Set<Long> seen = new HashSet<>();
        Set<String> roles = new HashSet<>(present);
        Set<Family> selectedFamilies = new HashSet<>(presentFamilies);
        List<RecommendationSuggestion> results = new ArrayList<>();
        BigDecimal remaining = budget;
        int limit = req.getMaxResults() <= 0 ? policy.maxResults() : Math.min(policy.maxResults(), req.getMaxResults());
        if (smallBasket) limit = 1;
        for (Ranked rank : ranked) {
            Candidate c = rank.candidate();
            Long id = c.item().getId();
            Family family = ProductFamilyService.resolve(c.item(),familyOverrides);
            if (seen.contains(id) || (family != Family.UNKNOWN && (selectedFamilies.contains(family) || roles.contains(family.role()))) || (!"UNKNOWN".equals(rank.role()) && roles.contains(rank.role()))
                    || rank.price().compareTo(remaining) > 0) continue;
            results.add(RecommendationSuggestion.builder().itemId(id).itemName(c.item().getName())
                    .imageUrl(c.item().getImageUrl()).price(rank.price()).source(c.source()).ruleId(c.ruleId())
                    .sourceItemId(c.sourceId()).isVeg(c.item().getIsVeg()).productType(c.item().getProductType() == null ? null : c.item().getProductType().name())
                    .sourceFamily(c.sourceId() == null ? null : basketFamilies.getOrDefault(c.sourceId(), Family.UNKNOWN).name())
                    .targetFamily(ProductFamilyService.resolve(c.item(),familyOverrides).name())
                    .reason("FAMILY".equals(c.source()) ? FamilyRelationshipService.relationship(
                            basketFamilies.get(c.sourceId()), ProductFamilyService.resolve(c.item(),familyOverrides),relationshipOverrides)
                            .map(FoodRelationshipPolicy.Relationship::reason).orElse("Complements your order")
                            : "AUTO".equals(c.source()) ? "Frequently ordered together" :
                            "MANUAL".equals(c.source()) ? "Pairs with your order" : "Complements your order")
                    .build());
            seen.add(id);
            roles.add(rank.role());
            if (family != Family.UNKNOWN) { selectedFamilies.add(family); roles.add(family.role()); }
            remaining = remaining.subtract(rank.price());
            if (results.size() >= limit) break;
        }
        return CartRecommendationResponse.builder().suggestions(results)
                .resolvedBy(results.isEmpty() ? "NO_ELIGIBLE_PAIRING" : "CONTEXTUAL").mealPeriod(period.name()).build();
    }

    private static double priority(RecommendationRule r) {
        return Math.max(-5, Math.min(10, r.getPriority() == null ? 0 : r.getPriority()));
    }
    private static boolean positive(BigDecimal p) { return p != null && p.signum() > 0; }
    private static boolean eligible(MenuItem i, Long location) {
        return i != null && i.getId() != null && i.getLocation() != null
                && Objects.equals(i.getLocation().getId(), location) && Boolean.TRUE.equals(i.getAvailable())
                && !Boolean.TRUE.equals(i.getIsHidden()) && !Boolean.TRUE.equals(i.getIsDeleted());
    }
    private static String normalize(String s) { return s == null ? "" : s.toLowerCase(Locale.ROOT).trim(); }
    private static String category(MenuItem i) { return i.getCategory() == null ? "" : normalize(i.getCategory().getName()); }
    static boolean isCombo(MenuItem i) {
        return (normalize(i.getName()) + " " + category(i)).matches(".*\\b(combos?|thalis?|meal deals?|meal boxes?)\\b.*");
    }
    static String role(MenuItem i, ItemClassificationResponse c) {
        return role(i,c,Map.of());
    }
    static String role(MenuItem i, ItemClassificationResponse c,Map<Long,Family> overrides) {
        if(overrides.containsKey(i.getId()))return ProductFamilyService.resolve(i,overrides).role();
        String raw = c != null && c.getComboRole() != null ? normalize(c.getComboRole().getName()) : "";
        String role = roleName(raw);
        if (!"UNKNOWN".equals(role)) return role;
        Family family = FoodRelationshipPolicy.family(i);
        if (family != Family.UNKNOWN) return family.role();
        return roleName(category(i));
    }
    private static String roleName(String raw) {
        if (raw.isBlank()) return "UNKNOWN";
        if (raw.matches(".*\\b(drinks?|beverages?|tea|coffee|juices?|shakes?|water)\\b.*")) return "DRINK";
        if (raw.matches(".*\\b(desserts?|sweets?|ice cream)\\b.*")) return "DESSERT";
        if (raw.matches(".*\\b(sides?|accompaniments?|raita|salads?|add[ -]?ons?)\\b.*")) return "ACCOMPANIMENT";
        if (raw.matches(".*\\b(snacks?|bakery|starters?)\\b.*")) return "SNACK";
        if (raw.matches(".*\\b(primary|mains?|main course|meals?|biryani|burgers?|pizza|rice|breakfast)\\b.*")) return "PRIMARY";
        return "UNKNOWN";
    }
    private static double compatibility(ItemClassificationResponse a, ItemClassificationResponse b) {
        if (a == null || b == null) return 0;
        var am = a.getMealTypes() == null ? List.<String>of() : a.getMealTypes().stream().map(t -> normalize(t.getName())).toList();
        var bm = b.getMealTypes() == null ? List.<String>of() : b.getMealTypes().stream().map(t -> normalize(t.getName())).toList();
        boolean sharedMeal = am.stream().anyMatch(bm::contains);
        if (!am.isEmpty() && !bm.isEmpty() && !am.contains("anytime") && !bm.contains("anytime") && !sharedMeal) return -1;
        var ac = a.getCuisineTypes() == null ? List.<Long>of() : a.getCuisineTypes().stream().map(t -> t.getId()).toList();
        var bc = b.getCuisineTypes() == null ? List.<Long>of() : b.getCuisineTypes().stream().map(t -> t.getId()).toList();
        return (sharedMeal ? 10 : 0) + (ac.stream().anyMatch(bc::contains) ? 10 : 0);
    }
    private Map<Long, BigDecimal> prices(List<Long> ids) {
        return priceRepo.findActivePricesForItems(ids, Instant.now()).stream()
                .filter(p -> positive(p.getSellingPrice()))
                .collect(Collectors.toMap(p -> p.getMenuItem().getId(), MenuItemSellingPriceHistory::getSellingPrice, (a,b) -> a));
    }
    private static CartRecommendationResponse empty(String reason) {
        return CartRecommendationResponse.builder().suggestions(List.of()).resolvedBy(reason).build();
    }
}
