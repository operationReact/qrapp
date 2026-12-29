import test from "node:test";
import assert from "node:assert/strict";
import { goalDraft, goalFact, goalOf, hoursText, howItWorks, isPersonal, levelResults, promoStatus, quietHours, rewardState, shortTerms } from "./promotions.js";
import { promotionForm, promotionProblem } from "./promotionForm.js";

const now = "2026-12-30T10:00", rule = (ruleType, params) => ({ ruleType, params: JSON.stringify(params) });
const promo = more => ({ id: 1, code: "A", isActive: true, promoType: "COUPON_CODE", rewardType: "FLAT_DISCOUNT", rewardValue: 30, rules: [], scopes: [], ...more });
const results = { days: 30, orders: { count: 100, sales: 12400 }, customers: { firstOrders: 1, regulars: 8, away: 23 }, hours: [[9, 5], [10, 6], [11, 9], [12, 30], [13, 28], [14, 8], [15, 2], [16, 1], [17, 4], [18, 5], [19, 2]].map(([hour, orders]) => ({ hour, orders })) };

test("status: used up is not live, and ended comes first", () => {
  assert.equal(promoStatus(promo(), now), "live");
  assert.equal(promoStatus(promo({ totalUsageLimit: 1, totalUsed: 1 }), now), "used");
  assert.equal(promoStatus(promo({ expiresAt: "2026-12-30T09:59:00", totalUsageLimit: 1, totalUsed: 1 }), now), "ended");
  assert.equal(promoStatus(promo({ startsAt: "2026-12-31T00:00:00" }), now), "upcoming");
  assert.equal(promoStatus(promo({ isActive: false }), now), "off");
});
test("the goal comes from the rules", () => {
  assert.equal(goalOf(promo()), "everyone");
  assert.equal(goalOf(promo({ rules: [rule("MIN_ORDER_AMOUNT", { minAmount: 200 })] })), "basket");
  assert.equal(goalOf(promo({ isFirstOrderOnly: true, rules: [rule("MIN_ORDER_AMOUNT", { minAmount: 200 })] })), "welcome");
  assert.equal(goalOf(promo({ rules: [rule("TIME_WINDOW", { from: "15:00" })] })), "quiet");
  assert.equal(goalOf(promo({ rules: [rule("INACTIVE_DAYS", { days: 30 })] })), "comeback");
  assert.equal(isPersonal(promo({ rules: [rule("CUSTOMER", { userId: 5 })] })), true);
});
test("terms in plain words", () => {
  assert.equal(hoursText({ days: [1, 2, 3, 4, 5], from: "15:00", to: "18:30" }), "Weekdays, 3 pm to 6:30 pm");
  assert.equal(hoursText({ days: [7, 6] }), "Weekends");
  const p = promo({ expiresAt: "2027-01-25T23:59:00", perUserLimit: 1, rules: [rule("MIN_ORDER_AMOUNT", { minAmount: 200 }), rule("PAST_ORDERS", { orders: 5 })], scopes: [{ scopeType: "RESTAURANT", scopeId: 3 }] });
  assert.equal(shortTerms(p, now), "After 5 orders · ₹200 or more · Until 25 Jan 2027");
  const how = Object.fromEntries(howItWorks(p, now, id => `Court ${id}`));
  assert.deepEqual([how.Who, how["Which orders"], how.When, how.Where, how["They get"], how.Limit], ["Customers who have placed 5 or more orders", "₹200 or more", "Until 25 Jan 2027", "Court 3", "₹30 off", "Once per customer"]);
});
test("facts and drafts come from the orders", () => {
  assert.deepEqual(quietHours(results.hours), { from: 15, to: 18, orders: 7 });
  assert.equal(quietHours([{ hour: 12, orders: 4 }]), null);
  assert.equal(quietHours([]), null);
  assert.equal(goalFact("quiet", results), "Quietest 3 pm to 6 pm, 7 orders");
  assert.equal(goalFact("basket", results), "Average order is ₹124");
  assert.equal(goalFact("welcome", results), "1 first order in 30 days");
  assert.equal(goalDraft("basket", results).minimum, "200");
  for (const id of ["welcome", "basket", "quiet", "regulars", "comeback", "everyone"]) for (const r of [results, undefined]) assert.equal(promotionProblem({ ...promotionForm(null, goalDraft(id, r)), code: "A" }), null, id);
});
test("a reward waits for its orders to be completed", () => {
  const earned = { level: 500, completedSpend: 95 }, code = promo({ rules: [rule("CUSTOMER", { userId: 5, minSpend: 500 })], totalUsageLimit: 1, totalUsed: 0 });
  assert.equal(rewardState(earned, code, now), "waiting");
  assert.equal(rewardState({ ...earned, completedSpend: 500 }, code, now), "ready");
  assert.equal(rewardState({ ...earned, usedOnOrder: "M-1" }, code, now), "used");
  assert.equal(rewardState(earned, undefined, now), "off");
  assert.deepEqual(levelResults({ thresholdAmount: 500 }, [earned, { level: "500.00", usedOnOrder: "M-1", saved: 5 }, { level: 1000 }]), { earned: 2, used: 1, given: 5 });
});
