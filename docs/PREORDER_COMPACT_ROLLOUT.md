# Compact pre-order rollout

## Customer contract
- Future dates only: tomorrow through today + 7 calendar days (India business date).
- Saturday and Sunday are closed, including direct API requests. Existing bookings are not cancelled.
- Advance notice and cutoff remain location-configurable; default is one day and 18:00 IST.
- Breakfast, Lunch and Dinner are the three meal tags. Default slots: 08:00–10:30, 11:30–14:00, 18:00–20:30, every 30 minutes. Location administrators can alter serving windows.
- One pickup per order; changing meals removes incompatible basket items. Existing eligible items remain selected when changing date.
- No customer phone entry or note field; customer checkout uses the authenticated account phone. Existing online/wallet settlement, payment verification and staff order lifecycle are preserved.

## Catalog readiness before release
The former implementation used a null/empty meal tag to mean every meal. The new implementation treats it as **unassigned**, not eligible for any scheduled meal. This avoids misleading counts and incorrectly offered food. Normal ordering eligibility is unchanged. Existing explicitly assigned breakfast/lunch/dinner tags remain valid. Retired Evening and custom tags are not automatically translated to Dinner (they may be snacks). Do not guess actual serving availability.

For every active food court:
1. In Admin > Pre-orders > Manage pre-order menu, identify Unassigned dishes.
2. Select actual dishes and explicitly assign Breakfast, Lunch, Dinner, or any permitted combination.
3. Set ordering availability to Regular + pre-orders or Pre-orders only as intended. Review prices, availability, images, and kitchen serving windows.
4. Verify counts for each meal, including dietary filters; confirm at least one expected dish appears in each supported meal.
5. Check any existing future orders on retired meal periods; honour them rather than cancelling automatically. Rescheduling requires eligibility under the new rules.

## Release checks
- Frontend production build and pre-order helper tests.
- Backend CI: schedule limits, meal assignments, capacity/locking and regression checks.
- Storefront and social location browser checks using fixtures, no actual payment.
- After deployment, verify real menu data for each active location; do not create a real customer order/payment for smoke testing.
