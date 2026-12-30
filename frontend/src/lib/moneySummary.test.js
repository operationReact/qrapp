import test from "node:test";
import assert from "node:assert/strict";
import { moneySummary } from "./moneySummary.js";

const operator = { operatingModel: "OPERATOR_MANAGED", locationId: 1, locationName: "Meenakshi Towers", operatorName: "Spicy Treatz", sales: 1050, gst: 50, platformFee: 70, revenueShare: 100, commissionTax: 30.6, packedSales: 210, packedGst: 10, gateway: 24.66, foodCost: 400, vendorReceives: 774.74, vendorProfit: 374.74, broEarns: 170, orders: 10, quantity: 12, quantityWithoutCost: 3 };
const own = { ...operator, operatingModel: "SELF_OPERATED", locationId: 2, operatorName: null, platformFee: 0, revenueShare: 0, commissionTax: 0, packedSales: 0, packedGst: 0, vendorReceives: 0, broEarns: 575.34, quantityWithoutCost: 1 };
const view = (report, key) => moneySummary(report).views.find(v => v.key === key);

test("the lines under each figure add up to it", () => {
  const report = { locations: [operator, own], days: [], ordersLeftOut: 0 };
  for (const { value, rows } of moneySummary(report).views) assert.equal(Math.round(rows.reduce((sum, row) => sum + row.value, 0) * 100), Math.round(value * 100));
  assert.equal(view(report, "earns").value, 745.34); assert.equal(view(report, "gst").value, 130.6); assert.equal(view(report, "operators").value, 774.74);
  assert.deepEqual(view(report, "gst").rows.map(row => row.value), [90, 10, 30.6]);
});
test("days are summed over locations, in order", () => {
  const report = { locations: [operator, own], days: [{ ...own, day: "2026-12-25" }, { ...operator, day: "2026-12-24" }, { ...operator, day: "2026-12-25" }, { operatingModel: "NOT_SET", day: "2026-12-23", sales: 9 }] };
  assert.deepEqual(view(report, "earns").days, [{ day: "2026-12-24", value: 170 }, { day: "2026-12-25", value: 745.34 }]);
});
test("orders that can't be counted are said, not guessed", () => {
  const { views, warnings, facts } = moneySummary({ locations: [{ operatingModel: "NOT_SET", sales: 69, orders: 1 }], days: [], ordersLeftOut: 2 });
  assert.deepEqual(views.map(v => [v.value, v.rows.length]), [[0, 0], [0, 0], [0, 0]]);
  assert.match(warnings[0], /^1 order not counted/); assert.match(warnings[1], /^2 paid orders not counted/); assert.equal(facts[0].value, 0);
});
test("an approved payout moves the difference to us, and the lines still add up", () => {
  const agreed = { ...operator, vendorReceives: 700, broEarns: 184.74, ownProducts: 60 }, { value, rows } = view({ locations: [agreed], days: [] }, "earns");
  assert.equal(value, 184.74); assert.deepEqual(rows.map(row => row.value), [70, 100, 14.74]); assert.equal(rows[2].name, "Left after approved payouts");
  assert.equal(view({ locations: [{ ...agreed, broEarns: 160 }], days: [] }, "earns").rows[2].name, "Fees given up");
});
