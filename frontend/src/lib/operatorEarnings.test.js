import assert from "node:assert/strict";
import test from "node:test";
import { operatorEarnings } from "./operatorEarnings.js";

const data = { orders: 3, payout: 194.53, dishAmount: 90, dishCost: 60, dishProfit: 30, dishesSold: 3, productShare: 20, productsSold: 2, otherOrders: 1, otherAmount: 84.53, days: [{ day: "2026-12-30", payout: 194.53 }] };
test("the parts of a payout add up to it, and profit is a part of the making cost", () => {
  const seen = operatorEarnings(data, { payout: 100 });
  assert.equal(Math.round((seen.rows.reduce((sum, row) => sum + row.value, 0) + seen.share) * 100) / 100, seen.payout);
  assert.deepEqual([seen.percent, seen.change, seen.estimated], [50, 95, true]);
});
test("nothing sold, or a cost that was never saved, shows no percentage", () => {
  assert.deepEqual([operatorEarnings({ payout: 0, days: [] }).percent, operatorEarnings({ payout: 0 }, { payout: 0 }).change], [null, null]);
  const seen = operatorEarnings({ ...data, dishCost: 40, dishProfit: 20, otherOrders: 0 });
  assert.equal(seen.rows.find(row => row.key === "other").value, 30);
  assert.ok(!seen.rows.some(row => row.key === "older"));
});
