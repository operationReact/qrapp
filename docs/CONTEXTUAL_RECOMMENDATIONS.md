# Bro & Bro contextual recommendations — operational guide and certification

## Scope
The shared contextual engine serves the customer drawer, checkout and admin preview. Promotions, independently curated menu highlights, product customizations and internal purchase learning remain separate. Recommendation settings are per location, not global. No external AI API is required.

## Administrator workflow
1. Open **Recommendations & Upselling** at /admin/recommendations and select a specific location.
2. Use the **Recommendation engine** switch at the top to enable or disable customer-cart recommendations. Super Admin can manage permitted locations; Admin is restricted to assigned locations. The server enforces location access, not just the UI. Existing locations default to enabled Balanced unless saved otherwise. Off preserves preferred intensity and all corrections. An open customer cart polls every 15 seconds while eligible; the next response applies the saved setting. Changes are not pushed instantly.
3. **Smart Pairings**: approve or reject statistically supported purchase suggestions. Approval does not need to create a permanent manual rule; learned candidates must continue to meet the evidence thresholds. Restore an explicit blocked pair here.
4. **Test Recommendations**: select menu products and run the shared engine without creating an order. It explains the matching source and current meal context when ranking occurs. Use the individual block action to suppress an unsuitable directional pair.
5. **Performance**: see recorded views, added-to-cart rate, most accepted pairings, attributed paid orders, units and net sales. Cart additions are not paid purchases.
6. **Advanced settings**: select Balanced or Gentle, optionally correct an unrecognized product family (Automatic resets the correction), or customize a directional family relationship using Automatic, Allow or Block. Family blocks suppress all sources when a matching source family is present. Allow is subject to eligibility checks. Manual rule and classification screens remain available for unusual exceptions.

## Ranking and constraints
- Validate basket location and live prices. Master switch takes precedence before any candidate ranking.
- Determine food family from conservative names or explicit location-scoped overrides. Unknown and multi-component names do not create inferred semantic relationships. Do not infer ingredients, allergens or dietary facts from names.
- Gather compatible default/custom family candidates, manual exceptions and accepted learned evidence.
- Exclude explicit item/family blocks, rejected learned pairs, duplicate items/roles, combos, unavailable/hidden/deleted or foreign-location items, products requiring active customizations, missing prices and non-vegetarian/unknown products for wholly vegetarian baskets.
- Skip combo baskets and main + accompaniment + drink baskets. Rank remaining candidates by bounded evidence, compatibility, missing roles, price and soft IST meal preference. No popularity-only fallback or unverified discounts.
- Balanced: up to two suggestions, combined budget 30% of the conservative unique-item subtotal. Below INR 100, one up to INR 30. Gentle: one, budget 20%; below INR 100, one up to INR 20. Off: none. Quantity-aware budget calculation is not implemented.
- Meal context: breakfast 06:00–11:00, lunch 11:00–15:00, snack 15:00–18:00, dinner 18:00–23:00, late night otherwise. This is a soft ranking preference, not an availability restriction. Scheduled preorder timing is not used.
- Semantic scan and product-family editor cover up to 500 visible prepared-food items per location. Catalogue-only retail items are excluded from contextual cart serving. Accepting or dismissing ends the current in-memory cart recommendation session.
- The existing taxonomy is fixed; administrators edit product assignments and directed relationships, not taxonomy definitions. Allowing the same role is invalid.

## Learning
Nightly default 01:30 IST, 90-day window. Distinct paid completed/delivered non-cancelled non-refunded orders, location-specific counts. New suggestions require at least five distinct purchases, directional confidence >=25%, lift >=1.10. Accepted pairs remain subject to current confidence/count thresholds; review history is preserved when evidence expires. Previously generated zero-discount, zero-priority item rules with reserved Auto: prefix are retained but not served as independent manual overrides; rename or deliberately edit a rule to retain an intentional override. This is a legacy naming/shape heuristic, not a migration or exact provenance marker.

## Commercial attribution
V175 stores optional order-line acceptance references. One accepted unit is counted per customer/reference, matched to authenticated interaction identity, source/target and location within 24 hours, using paid fulfilled non-refunded orders. Net sales use recorded taxable amount per unit after discount and before GST. Anonymous and historical unlinked events, lost tracking events and preorders are not attributed. Client-generated references are observational attribution, not tamper-proof proof of impression or causal uplift. Controlled experimentation is needed for causal incremental revenue. No test purchase is created in production.

## Certification matrix
| Area | Evidence | Required verification |
| --- | --- | --- |
| Ranking and relevance | RecommendationEngineServiceTest | CI pass: cold start, known/unknown families, availability, dietary safeguards, budgets, duplicate roles, complete meals, rejected pairs, custom overrides, meal context |
| Master control | RecommendationEngineServiceTest + admin browser fixture | CI pass: persistence, preferred mode retention, customer/admin shared contract, off, re-enable |
| Admin authorization | RecommendationEngineServiceTest | CI pass: denied cross-location policy and correction reads/writes before service mutation |
| Manual/learned separation | RecommendationRuleServiceTest | CI pass: approval and legacy rule suppression, intentional overrides |
| Purchase learning | CoOccurrencePurchaseDatabaseTest | PostgreSQL CI pass: repeated lines, completed/paid, refunds and location counts |
| Paid attribution | PaidRecommendationAttributionDatabaseTest | PostgreSQL CI pass: duplicate refs, mismatch, refunds, timing, discounted net unit |
| Customer UI | customer-home-browser-check.mjs | Browser fixture pass: add/dismiss, reference persisted, responsive cart |
| Admin UI | admin-sidebar-check.mjs | Browser fixture pass: all three tabs, switch, preview, block/restore, product and family save/reset, paid dashboard |
| Production | backend-deploy-prod.yml | successful deployment and non-mutating smoke for both cart API contracts and unauthenticated admin denial |
| Real menu acceptance | authorized location, actual menu and test customer | Not covered by fixtures; verify representative real menu baskets, assigned admin permissions, and paid attribution on a controlled purchase when permitted |

Do not equate CI or fixture success with a paid production end-to-end transaction. Record actual workflow links, commit and remaining gaps before signing off.
