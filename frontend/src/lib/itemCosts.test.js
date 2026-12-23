import test from "node:test";
import assert from "node:assert/strict";
import { byCategory, costUpdates, fillCosts, profitOn } from "./itemCosts.js";

const dosa = { id: 1, price: 39, estimatedCost: null }, idly = { id: 2, price: 49, estimatedCost: 20 }, free = { id: 3, price: 0, estimatedCost: null };
test("filling costs only touches empty ones and nothing is saved twice", () => {
  const edits = fillCosts([dosa, idly, free], {}, 35);
  assert.deepEqual(edits, { 1: "14" });
  assert.deepEqual(costUpdates([dosa, idly, free], edits), [{ id: 1, estimatedCost: 14 }]);
  assert.deepEqual(fillCosts([dosa], { 1: "10" }, 35), { 1: "10" });
  assert.deepEqual(costUpdates([idly], { 2: "20" }), []);
  assert.deepEqual(costUpdates([idly], { 2: "" }), []);
  assert.deepEqual(costUpdates([idly], { 2: "-1" }), []);
});
test("profit is null until known, and can be a loss", () => {
  assert.equal(profitOn(39, ""), null);
  assert.deepEqual(profitOn(40, "50"), { amount: -10, percent: -25 });
  assert.deepEqual(profitOn(50, 40), { amount: 10, percent: 20 });
});
test("items keep their order inside categories", () => {
  assert.deepEqual(byCategory([{ id: 1, category: { name: "A" } }, { id: 2 }, { id: 3, category: { name: "A" } }]).map(g => [g.name, g.rows.length]), [["A", 2], ["No category", 1]]);
});
