import test from "node:test";
import assert from "node:assert/strict";
import { amountOf, billOf, byStage, canTick, filtersFor, isLate, timeWords, waited, withTick } from "./kitchenQueue.js";

const order = (status, extra = {}) => ({ id: 1, status, stageAgeMinutes: 29, delayed: true, paymentStatus: "PAID", items: [{ lineId: 1, name: "Chapathi Combo" }, { lineId: 2, name: "Lemon Soda" }], ...extra });

test("ready food is waiting, not late", () => {
  assert.equal(isLate(order("READY")), false);
  assert.equal(timeWords(order("READY")), "Waiting 29m");
  assert.equal(timeWords(order("PREPARING")), "29m late");
  assert.equal(timeWords(order("ORDER_PLACED", { delayed: false, stageAgeMinutes: 2 })), "2m");
});

test("orders are grouped the way a kitchen works, without empty groups", () => {
  const groups = byStage([order("READY", { id: 2 }), order("ORDER_PLACED", { id: 3 }), order("ORDER_PLACED", { id: 4 })]);
  assert.deepEqual(groups.map((group) => [group.label, group.orders.map((o) => o.id)]), [["New", [3, 4]], ["Ready", [2]]]);
  assert.deepEqual(byStage([]), []);
});

test("minutes stay visible past the hour", () => {
  assert.deepEqual([0, 59, 60, 80, 1440, 1620].map(waited), ["0m", "59m", "1h", "1h 20m", "1d", "1d 3h"]);
});

test("collect what the customer owes after a coupon", () => {
  assert.equal(amountOf({ total: 188, customerPaid: 168 }), "168");
  assert.equal(amountOf({ total: 25 }), "25");
  assert.equal(amountOf({ total: 12, customerPaid: 1234.5 }), "1,234.5");
});

test("items can be ticked only while several are being made", () => {
  assert.equal(canTick(order("PREPARING")), true);
  assert.equal(canTick(order("READY")), false);
  assert.equal(canTick(order("PREPARING", { items: [{ lineId: 1 }] })), false);
  assert.equal(canTick(order("PREPARING", { items: [{}, {}] })), false, "an older server sends no line ids");
});

test("a tick shows at once wherever the order is on screen", () => {
  const ticked = (data) => withTick(data, 1, 2, true);
  assert.equal(ticked([order("PREPARING"), { id: 2, items: [{ lineId: 2 }] }])[0].items[1].ready, true);
  assert.equal(ticked([{ id: 2, items: [{ lineId: 2 }] }])[0].items[0].ready, undefined);
  assert.equal(ticked({ content: [order("PREPARING")] }).content[0].items[1].ready, true);
  assert.equal(ticked(order("PREPARING")).items[1].ready, true);
  assert.equal(ticked(undefined), undefined);
});

test("filters appear when there are enough orders, and only useful ones", () => {
  assert.deepEqual(filtersFor([order("READY")], "ALL"), []);
  const many = [order("READY"), order("READY"), order("PREPARING"), order("PREPARING", { paymentStatus: "PENDING", paymentMethod: "PAY_AT_STALL" })];
  assert.deepEqual(filtersFor(many, "ALL").map((f) => `${f.label} ${f.count}`), ["All 4", "Cooking 2", "Ready 2", "Late 2", "Unpaid 1"]);
  assert.deepEqual(filtersFor([], "LATE").map((f) => f.label), ["All", "Late"]);
});

test("the bill names what each amount is", () => {
  const bill = billOf({ total: 188, customerPaid: 188, baseAmount: 188, discountAmount: 0, taxableAmount: 179.05, cgstAmount: 4.48, sgstAmount: 4.47, totalTax: 8.95 });
  assert.deepEqual(bill, [["Items, GST included", 188], ["Amount before GST", 179.05], ["CGST", 4.48], ["SGST", 4.47]]);
  assert.equal(billOf({ customerPaid: 105, baseAmount: 100, taxableAmount: 100, totalTax: 5 })[0][0], "Items before GST");
  assert.deepEqual(billOf({ customerPaid: 90, baseAmount: 100, discountAmount: 10 }), [["Items, GST included", 100], ["Discount", -10]]);
});
