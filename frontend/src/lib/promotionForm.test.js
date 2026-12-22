import test from "node:test";
import assert from "node:assert/strict";
import { businessNow, cleanCode, conditions, endAfter, giveawayWarning, promotionForm, promotionPayload, promotionProblem, promotionTitle, rewardText, suggestedCode } from "./promotionForm.js";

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
  assert.equal(suggestedCode({ ...f, firstOrder: true }), "WELCOME120");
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
