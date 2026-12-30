import test from "node:test";
import assert from "node:assert/strict";
import { brandsOf, dueText, filterItems, itemBody, itemForm, itemProblem, needsOf, saleParts, splitSale, suggestedPrice, upiLink } from "./exclusiveMenu.js";

const terms = { gatewayFee: 1.99, gatewayTax: 18 };
test("the price covers the cost, the profit, GST and the payment charge", () => {
  assert.equal(suggestedPrice(80, 50, 5, null, terms), 130);
  assert.equal(suggestedPrice(40, 50, 5, "", terms), 65);
  assert.equal(suggestedPrice(80, 50, 5, 120, terms), 120); // Never above the price on the pack.
  assert.equal(suggestedPrice("", 50, 5, null, terms), null);
});
test("every rupee of a sale is accounted for, the same as on the server", () => {
  const split = splitSale(130, 80, 5, 20, terms);
  assert.deepEqual(split, { price: 130, cost: 80, gst: 6.19, gateway: 3.06, profit: 43.81, operator: 8.76, ours: 31.99 });
  assert.equal(Math.round(saleParts(split).reduce((sum, part) => sum + part.value, 0) * 100), 13000);
  assert.equal(splitSale(130, 80, 5, "", terms).operator, null);
  assert.equal(splitSale(80, 90, 5, 20, terms).operator, 0); // A loss is ours, never the operator's.
  assert.equal(splitSale("", 80, 5, 20, terms), null);
});
const item = more => ({ name: "Mango", brand: "Amma", supplierName: "Sri", price: 130, suggested: 130, sharePercent: 20, stock: 9, lowStockAt: 5, visible: true, removed: false, cost: 80, profitPercent: 50, gstRate: 5, ...more });
test("what needs someone is counted and can be filtered", () => {
  const menu = { operatorRun: true, items: [item(), item({ name: "Lime", brand: "Zed", sharePercent: null, visible: false }), item({ name: "Old", removed: true, stock: 0 }), item({ name: "Tomato", suggested: 140, stock: 2 })] };
  assert.deepEqual(needsOf(menu).map(need => [need.key, need.count]), [["share", 1], ["price", 1], ["low", 1], ["hidden", 1]]);
  assert.deepEqual(needsOf({ ...menu, operatorRun: false }).map(need => need.key), ["price", "low", "hidden"]);
  assert.deepEqual(filterItems(menu, { need: "removed" }).map(row => row.name), ["Old"]);
  assert.deepEqual(filterItems(menu, { search: "sri", brand: "Zed" }).map(row => row.name), ["Lime"]);
  assert.deepEqual(brandsOf(menu), [{ name: "Amma", count: 2 }, { name: "Zed", count: 1 }]);
});
test("the form keeps a typed price, and says what to correct first", () => {
  assert.equal(itemForm(item()).price, "");
  assert.equal(itemForm(item({ price: 149 })).price, "149");
  const form = { ...itemForm(null, 7), name: "Mango", category: "Pickles", cost: "80", profitPercent: "50" };
  assert.equal(itemProblem(form, true, terms).field, "sharePercent");
  assert.equal(itemProblem({ ...form, visible: false }, true, terms), null);
  assert.equal(itemProblem({ ...form, profitPercent: "0.5" }, false, terms).field, "profitPercent");
  assert.equal(itemProblem({ ...form, price: "130", printedMrp: "120" }, false, terms).field, "price");
  assert.deepEqual([itemBody(form).price, itemBody(form).supplierId, itemBody(form).openingStock, itemBody(form, 3).openingStock], [null, 7, 0, null]);
});
test("payment days and the UPI link", () => {
  assert.equal(dueText("2026-12-29", "2026-12-30"), "Overdue by 1 day");
  assert.equal(dueText("2026-12-30", "2026-12-30"), "Due today");
  assert.equal(dueText("2027-01-02", "2026-12-30"), "Due in 3 days");
  assert.equal(dueText(null, "2026-12-30"), "");
  assert.equal(upiLink({ upiId: "sri@okbank", name: "Sri & Co" }, 70), "upi://pay?pa=sri%40okbank&pn=Sri%20%26%20Co&am=70.00&cu=INR");
});
