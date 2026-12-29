import test from "node:test";
import assert from "node:assert/strict";
import { averageProfit, dishNumbers, dishPay, mustAsk, needsCost, numbersProblem, sheetChanges } from "./dishPay.js";
import { buildMenuEditPayload } from "./menuEditPayload.js";

const dish = { id: 1, cost: 50, profitPercent: 50, receives: 75.4, waitingCost: null, waitingProfitPercent: null };
const waiting = { ...dish, id: 2, waitingCost: 60, waitingProfitPercent: 40 };

test("shows what the menu gives now, and the aim once a number changes", () => {
  assert.deepEqual(dishPay(dish, "50", "50"), { cost: 50, profit: 25.4, receives: 75.4, exact: true });
  assert.deepEqual(dishPay(dish, "60", "50"), { cost: 60, profit: 30, receives: 90, exact: false });
  assert.deepEqual(dishPay(waiting, "60", "40"), { cost: 60, profit: 24, receives: 84, exact: false });
  assert.equal(dishPay(undefined, "", "50"), null); assert.equal(dishPay(undefined, "20", ""), null);
});
test("starts from the numbers being checked", () => {
  assert.deepEqual(dishNumbers(waiting), { estimatedCost: "60", targetProfit: "40" });
  assert.deepEqual(dishNumbers(undefined), { estimatedCost: "", targetProfit: "" });
});
test("asks only when there is something to ask", () => {
  assert.equal(mustAsk(dish, "50.00", "50"), false); assert.equal(mustAsk(dish, "51", "50"), true);
  assert.equal(mustAsk({ ...dish, receives: null }, "50", "50"), true); assert.equal(mustAsk(undefined, "50", "50"), true);
});
test("checks both numbers", () => {
  assert.equal(numbersProblem("20", "0"), null);
  assert.match(numbersProblem("0", "50"), /costs to make/); assert.match(numbersProblem("20", ""), /profit/); assert.match(numbersProblem("20", "-5"), /profit/);
});
test("average and missing costs", () => {
  assert.equal(averageProfit([dish, { ...dish, profitPercent: 100 }, { ...dish, receives: null, profitPercent: 900 }]), 75); assert.equal(averageProfit([]), null);
  assert.equal(needsCost({ cost: null }), true); assert.equal(needsCost(waiting), false); assert.equal(needsCost({ cost: null, waitingCost: 9 }), false);
});
test("sends only finished, changed rows", () => {
  const all = { 1: dish, 2: waiting, 3: undefined }, items = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.deepEqual(sheetChanges(items, id => all[id], { 1: { targetProfit: "50" }, 2: { estimatedCost: "65" }, 3: { estimatedCost: "20" } }),
    { updates: [{ id: 2, estimatedCost: 65, targetProfitPercent: 40 }], wrong: [3] });
});
test("an admin's edit never carries a price, and carries the numbers only when they are asked for", () => {
  const form = { name: "Dosa", price: "99", description: "", categoryId: 1, estimatedCost: "20", targetProfit: "50", imageUrl: "" };
  const quiet = buildMenuEditPayload({ ...form, asksForPrice: false }), asks = buildMenuEditPayload({ ...form, asksForPrice: true });
  for (const key of ["price", "estimatedCost", "targetProfitPercent"]) assert.equal(key in quiet, false, key);
  assert.equal("price" in asks, false); assert.equal(asks.estimatedCost, 20); assert.equal(asks.targetProfitPercent, 50);
  assert.equal(buildMenuEditPayload(form).price, 99);
});
