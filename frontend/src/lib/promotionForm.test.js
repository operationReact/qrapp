import test from "node:test";
import assert from "node:assert/strict";
import { workedExample, businessNow, cleanCode, conditions, endAfter, giveawayWarning, promotionForm, promotionPayload, promotionProblem, promotionTitle, rewardText, suggestedCode } from "./promotionForm.js";

const saved = { id: 1, code: "SAVE120", title: "Mine", promoType: "COUPON_CODE", stackMode: "MULTIPLE_ALLOWED", isFirstOrderOnly: true, startsAt: "2026-12-23T10:00:00", expiresAt: "2026-12-31T23:59:00", totalUsageLimit: 100, perUserLimit: 1, rewardType: "FLAT_DISCOUNT", rewardValue: 120.00, rewardMaxCap: null,
  rules: [{ ruleType: "MIN_ORDER_AMOUNT", params: "{\"minAmount\":499}" }, { ruleType: "PER_USER_LIMIT", params: "{}" }], scopes: [{ scopeType: "RESTAURANT", scopeId: 1 }, { scopeType: "CATEGORY", scopeId: 7 }] };

test("saving an unchanged promotion changes nothing, including its times, minimum and location", () => {
  const body = promotionPayload(promotionForm(saved));
  assert.equal(body.startsAt, saved.startsAt);
  assert.equal(body.expiresAt, saved.expiresAt);
  assert.deepEqual(body.scopes, saved.scopes);
  assert.deepEqual(body.rules.map(r => r.ruleType).sort(), ["MIN_ORDER_AMOUNT", "PER_USER_LIMIT"]);
  assert.equal(JSON.parse(body.rules.at(-1).params).minAmount, 499);
  assert.deepEqual([body.code, body.title, body.stackMode, body.totalUsageLimit, body.perUserLimit, body.isFirstOrderOnly, body.reward.value], ["SAVE120", "Mine", "MULTIPLE_ALLOWED", 100, 1, true, 120]);
});
test("a new promotion names itself until a name is typed", () => {
  const f = { ...promotionForm(), value: "120", minimum: "499" };
  assert.equal(promotionTitle(f), "₹120 off on orders of ₹499 or more");
  assert.equal(promotionTitle({ ...f, title: "Lunch", titleEdited: true }), "Lunch");
  assert.equal(suggestedCode(f), "SAVE120");
  assert.equal(suggestedCode({ ...f, audience: "NEW" }), "WELCOME120");
  assert.equal(rewardText({ rewardType: "PERCENTAGE_DISCOUNT", value: "20", cap: "100" }), "20% off, up to ₹100");
});
test("problems point at the field", () => {
  const ok = { ...promotionForm(), value: "120", minimum: "499", code: "A" };
  assert.equal(promotionProblem(ok), null);
  assert.equal(promotionProblem({ ...ok, value: "" }).field, "value");
  assert.equal(promotionProblem({ ...ok, rewardType: "PERCENTAGE_DISCOUNT" }).field, "value");
  assert.equal(promotionProblem({ ...ok, code: "" }).field, "code");
  assert.equal(promotionProblem({ ...ok, code: "", promoType: "AUTOMATIC_DISCOUNT" }), null);
  assert.equal(promotionProblem({ ...ok, startsAt: "2026-12-25T10:00", expiresAt: "2026-12-25T09:00" }).field, "expiresAt");
  assert.equal(promotionProblem({ ...ok, perUser: "1.5" }).field, "perUser");
});
test("free orders are pointed out", () => {
  assert.match(giveawayWarning({ ...promotionForm(), value: "120" }), /₹120 or less would be free/);
  assert.equal(giveawayWarning({ ...promotionForm(), value: "120", minimum: "499" }), "");
});
test("codes, dates and conditions", () => {
  assert.equal(cleanCode("new year 50%"), "NEWYEAR50");
  assert.equal(businessNow(new Date("2026-12-22T20:00:00Z")), "2026-12-23T01:30");
  assert.equal(endAfter(7, "2026-12-28T10:00"), "2027-01-04T23:59");
  assert.deepEqual(conditions(promotionForm(saved), "2026-12-22T10:00"), ["Orders of ₹499 or more", "First order only", "Selected food only", "From 23 Dec", "Until 31 Dec"]);
});
test("who and when are saved as rules, and read back the same", () => {
  const f = { ...promotionForm(null, { value: "10", rewardType: "PERCENTAGE_DISCOUNT", code: "A", audience: "AWAY", audienceDays: "45", timed: true, days: [5, 1], from: "15:00", to: "18:00" }) };
  assert.equal(promotionProblem(f), null);
  const body = promotionPayload(f);
  assert.deepEqual(body.rules.map(r => [r.ruleType, JSON.parse(r.params)]), [["INACTIVE_DAYS", { days: 45 }], ["TIME_WINDOW", { days: [1, 5], from: "15:00", to: "18:00" }]]);
  const again = promotionForm({ ...body, id: 1, rewardType: "PERCENTAGE_DISCOUNT", rewardValue: 10 }, { audience: "NEW" });
  assert.deepEqual([again.audience, again.audienceDays, again.timed, again.days, again.from], ["AWAY", "45", true, [1, 5], "15:00"]);
  assert.deepEqual(promotionPayload(again).rules, body.rules);
  assert.equal(promotionPayload({ ...f, audience: "REGULARS", timed: false }).rules[0].params, "{\"orders\":5}");
  assert.equal(promotionPayload({ ...f, audience: "NEW" }).isFirstOrderOnly, true);
  assert.equal(promotionProblem({ ...f, to: "14:00" }).field, "to");
  assert.equal(promotionProblem({ ...f, audienceDays: "" }).field, "audienceDays");
});
test("a personal code stays with its customer after an edit", () => {
  const rule = { ruleType: "CUSTOMER", params: "{\"userId\":5,\"minSpend\":500}" };
  assert.deepEqual(promotionPayload(promotionForm({ ...saved, rules: [rule] })).rules, [rule]);
});
test("the example shows where the number comes from", () => {
  const f = { ...promotionForm(), rewardType: "PERCENTAGE_DISCOUNT", value: "10", cap: "50", minimum: "200" };
  assert.equal(workedExample(f).text, "10% of ₹200 is ₹20. The customer pays ₹180. You never give more than ₹50 on one order.");
  assert.equal(workedExample({ ...f, minimum: "1000" }).text, "10% of ₹1,000 is ₹100, limited to ₹50. The customer pays ₹950.");
  assert.equal(workedExample({ ...f, rewardType: "FLAT_DISCOUNT", value: "30", minimum: "" }).text, "₹30 comes off. The customer pays ₹170.");
  assert.equal(workedExample({ ...f, value: "" }), null);
});
