# Bro & Bro contextual recommendation engine

## Architecture (food relationship release)
The public cart drawer, checkout and the admin preview all use RecommendationEngineService. The existing rule tables, approved and rejected learned pairs, classifications, promotions and product add-ons remain intact.

1. Validate the basket against the location and live menu/price records.
2. Recognize food families from conservative product-name patterns. Multi-component or unknown names do not produce semantic pairings; no ingredients or dietary facts are inferred.
3. Gather candidates from directed food-family relationships (FoodRelationshipPolicy), manual rules including meal companions, and approved historical pairings.
4. Exclude rejected target pairs, duplicates, combos, items with active customizations, unavailable/hidden/deleted or cross-location products, unpriced items, and non-vegetarian/unknown items for all-vegetarian baskets.
5. Check classification compatibility and existing component roles. Complete main + side + drink baskets and combo baskets do not receive extra recommendations.
6. Rank using bounded evidence, classification fit, missing roles and price suitability. Deterministic tie-break: item ID. No popularity-only fallback. No unverified savings claims.

## Initial policy
- Up to two recommendations within 30% of the conservative unique-item live subtotal.
- Baskets below INR 100: one recommendation at most, priced no higher than INR 30.
- Semantic candidates are searched within the first 500 visible prepared-food items of the current location; manual and learned candidates are not limited by this scan.
- Catalogue-only retail items are not yet supported by the shared recommendation contract.
- An accepted or dismissed recommendation ends the current cart session's upsell.
- Existing rejected learned pairs block recommendations of the target from that basket, including semantic suggestions.

## Admin
Use **Recommendations & Upselling**. Choose a specific location. The workspace displays real active-rule and learned-pair review counts, a live basket preview with source and explanation, and links to the retained product intelligence, manual override and learned-pair screens. Product customizations are under Menu Management. Existing bookmarked management URLs are supported.

## Deliberate limitations / follow-up
Family relationships and thresholds are versioned in code for now; editable family taxonomy, persistent per-location controls, explicit arbitrary-pair blocks, true quantity-aware basket totals, time-of-day relevance, completed-order learning improvements, recommendation-to-paid-order attribution, controlled experiments and full retail support are separate follow-ups. The current implementation does not infer allergens, ingredients, or customer dietary requirements from product names. No paid AI API or database migration is needed for this release.

## Validation
RecommendationEngineServiceTest covers cold start, valid and rejected pairings, small baskets, completed meal, duplicate roles, location, availability, customization, vegetarian safeguards, missing rules and discounts. Admin sidebar browser validation exercises navigation and the preview request/render path using fixtures at mobile and desktop widths. Actual production recommendation outcomes require location-specific menu verification after release.
