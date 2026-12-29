import test from "node:test";
import assert from "node:assert/strict";
import { rateOf, shareOk, shareSplit } from "./operatorShare.js";
import { createBody, productForm, productProblem } from "./mrpProduct.js";

test("the profit on a pack is split to the paisa, as the server does", () => {
  assert.deepEqual(shareSplit(40, 24.29, 20, 40), { price: 40, gst: 11.43, cost: 24.29, profit: 4.28, operator: 0.86, ours: 3.42 });
  assert.deepEqual(shareSplit("105", "60", "25", null), { price: 105, gst: 5, cost: 60, profit: 40, operator: 10, ours: 30 });
  assert.equal(shareSplit(105, 60, "", null).operator, null); assert.equal(shareSplit(105, 60, 0, null).operator, 0);
  assert.deepEqual([shareSplit(105, 200, 25, null)].map(s => [s.profit, s.operator]), [[-100, 0]], "A loss is never shared");
  for (const missing of [["", 60], [105, ""], [105, 0]]) assert.equal(shareSplit(...missing, 20, null), null);
});
test("a share is a percentage from 0 to 100", () => {
  assert.deepEqual(["0", "12.5", "100", "", "101", "-1", "1.234", "x"].map(shareOk), [true, true, true, false, false, false, false, false]);
  assert.equal(Math.round(rateOf({ mrp: 40, taxableAmount: 28.57, taxProfileId: 4 })), 40); assert.equal(rateOf({ mrp: 40, taxProfileId: null, taxableAmount: 40 }), null);
});
test("at an operator's food court a product needs a share, and a cost to share the profit from", () => {
  const form = { ...productForm(), name: "Cola", mrp: "40", costPrice: "24" };
  assert.equal(productProblem(form, true), null); assert.equal(productProblem(form, true, true).field, "operatorSharePercent");
  assert.equal(productProblem({ ...form, operatorSharePercent: "0", costPrice: "" }, true, true), null);
  assert.equal(productProblem({ ...form, operatorSharePercent: "20", costPrice: "" }, true, true).field, "costPrice");
  assert.equal(createBody({ ...form, operatorSharePercent: "20" }, "1").operatorSharePercent, 20); assert.equal(createBody(form, "1").operatorSharePercent, null);
});
