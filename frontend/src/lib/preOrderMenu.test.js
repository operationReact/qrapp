import test from "node:test";
import assert from "node:assert/strict";
import { groupPreOrderMenu, pruneCartForPeriod, servedInPeriod } from "./preOrderMenu.js";

const items = [
  { id: 1, name: "Mini Thali", isVeg: true, category: { id: 2, name: "Meals", displayOrder: 2 }, preorderMealPeriods: ["lunch"] },
  { id: 2, name: "Puri Bhaji", isVeg: true, category: { id: 1, name: "Breakfast", displayOrder: 1 }, preorderMealPeriods: ["breakfast"] },
  { id: 3, name: "Cheese Sandwich", isVeg: true, category: { id: 3, name: "Sandwiches", displayOrder: 3 }, preorderMealPeriods: [] },
  { id: 4, name: "Chicken Combo", isVeg: false, category: { id: 2, name: "Meals", displayOrder: 2 } },
];

test("groups by menu category in display order", () => {
  assert.deepEqual(groupPreOrderMenu(items).map(s => s.name), ["Breakfast", "Meals", "Sandwiches"]);
});
test("filters by meal period, diet and search", () => {
  assert.deepEqual(groupPreOrderMenu(items, { periodId: "breakfast" }).flatMap(s => s.items.map(i => i.id)), [2, 4, 3]);
  assert.deepEqual(groupPreOrderMenu(items, { diet: "NONVEG" }).flatMap(s => s.items.map(i => i.id)), [4]);
  assert.deepEqual(groupPreOrderMenu(items, { search: "sandwich" }).map(s => s.name), ["Sandwiches"]);
  assert.deepEqual(groupPreOrderMenu(items, { search: "meals" }).flatMap(s => s.items.map(i => i.id)), [1, 4]);
});
test("dishes without periods are always served", () => {
  assert.equal(servedInPeriod(items[2], "evening"), true);
  assert.equal(servedInPeriod(items[0], "evening"), false);
});
test("prunes cart items not served at the new time", () => {
  assert.deepEqual(pruneCartForPeriod({ 1: 2, 3: 1 }, items, "breakfast"), { kept: { 3: 1 }, removed: ["Mini Thali"] });
});
