import test from "node:test";
import assert from "node:assert/strict";
import { amountOf, billOf, byDay, dayOf, pickupTime, prepList, PRE_STAGES, canTick, dishesOf, isLate, shelvesOf, timeWords, toneOf, waited, moved, withOrder, withTick } from "./kitchenQueue.js";

const order = (status, extra = {}) => ({ id: 1, status, stageAgeMinutes: 29, delayed: true, paymentStatus: "PAID", items: [{ lineId: 1, name: "Chapathi Combo" }, { lineId: 2, name: "Lemon Soda" }], ...extra });

test("ready food is waiting, not late", () => {
  assert.equal(isLate(order("READY")), false);
  assert.equal(timeWords(order("READY")), "Waiting 29m");
  assert.equal(timeWords(order("PREPARING")), "29m late");
  assert.equal(timeWords(order("ORDER_PLACED", { delayed: false, stageAgeMinutes: 2 })), "2m");
});

test("three shelves, longest wait first, empty ones included", () => {
  const shelves = shelvesOf([order("READY", { id: 2 }), order("ORDER_PLACED", { id: 3, stageAgeMinutes: 1 }), order("ORDER_PLACED", { id: 4, stageAgeMinutes: 9 })]);
  assert.deepEqual(shelves.map((shelf) => [shelf.label, shelf.orders.map((o) => o.id)]), [["New", [4, 3]], ["Cooking", []], ["Ready", [2]]]);
});

test("every status has its own colour", () => {
  const calm = { delayed: false };
  assert.deepEqual([order("ORDER_PLACED", calm), order("PREPARING", calm), order("PREPARING"), order("READY"), order("READY", { paymentStatus: "PENDING", paymentMethod: "PAY_AT_STALL" })].map(toneOf), ["NEW", "COOKING", "LATE", "READY", "PAY"]);
});

test("the same dish from several orders is one row", () => {
  const dishes = dishesOf([
    order("PREPARING", { id: 1, items: [{ lineId: 1, name: "Dosa", quantity: 2 }, { lineId: 2, name: "Soda", quantity: 1, ready: true }] }),
    order("ORDER_PLACED", { id: 2, items: [{ lineId: 3, name: "Soda", quantity: 1 }, { lineId: 4, name: "Dosa", quantity: 1 }] }),
    order("READY", { id: 3, items: [{ lineId: 5, name: "Dosa", quantity: 9 }] }),
  ]);
  assert.deepEqual(dishes.map((d) => [d.name, d.count, d.lines.map((l) => [l.order.id, l.last])]), [["Dosa", 3, [[1, true], [2, false]]], ["Soda", 1, [[2, false]]]]);
  const ticked = dishesOf([order("PREPARING", { items: [{ lineId: 1, name: "Dosa", ready: true }] })]);
  assert.equal(ticked.length, 1, "an order with every item ticked does not vanish before it is marked ready");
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

test("a moved order changes shelf at once, and only that order", () => {
  const next = withOrder([order("PREPARING"), order("PREPARING", { id: 2 })], 1, (o) => moved(o, "READY"));
  assert.deepEqual(next.map((o) => [o.id, o.status, isLate(o)]), [[1, "READY", false], [2, "PREPARING", true]]);
  assert.equal(next[0].items.every((item) => item.ready), true);
  assert.equal(moved(order("READY"), "PREPARING").items.some((item) => item.ready), false);
});

test("the bill names what each amount is", () => {
  const bill = billOf({ total: 188, customerPaid: 188, baseAmount: 188, discountAmount: 0, taxableAmount: 179.05, cgstAmount: 4.48, sgstAmount: 4.47, totalTax: 8.95 });
  assert.deepEqual(bill, [["Items, GST included", 188], ["Amount before GST", 179.05], ["CGST", 4.48], ["SGST", 4.47]]);
  assert.equal(billOf({ customerPaid: 105, baseAmount: 100, taxableAmount: 100, totalTax: 5 })[0][0], "Items before GST");
  assert.deepEqual(billOf({ customerPaid: 90, baseAmount: 100, discountAmount: 10 }), [["Items, GST included", 100], ["Discount", -10]]);
});

test("pre-orders: every stage has its colour, and only uncooked plates count", () => {
  assert.equal(new Set(Object.values(PRE_STAGES).map((stage) => stage.tone)).size, 4);
  const dishes = prepList([
    { status: "ORDER_PLACED", items: [{ itemId: 1, name: "Idli", quantity: 2 }, { itemId: 2, name: "Dosa", quantity: 3 }] },
    { status: "PREPARING", items: [{ itemId: 1, name: "Idli", quantity: 4 }, { itemId: 2, name: "Dosa", quantity: 9, ready: true }] },
    { status: "READY", items: [{ itemId: 1, name: "Idli", quantity: 50 }] }, { status: "COMPLETED" }]);
  assert.deepEqual(dishes.map((dish) => [dish.name, dish.count]), [["Idli", 6], ["Dosa", 3]]);
});
test("pickup times and days are read as India time, wherever the screen is", () => {
  assert.equal(pickupTime("2026-12-25T00:05:00"), "12:05 am");
  assert.equal(pickupTime("2026-12-25T13:30:00"), "1:30 pm");
  assert.equal(pickupTime(null), "—");
  assert.deepEqual(dayOf("2026-12-25"), { weekday: "Fri", day: "25", month: "Dec" });
});
test("finished orders are grouped once per day, newest day first", () => {
  assert.deepEqual(byDay([{ id: 1, completedAt: "2026-12-24T10:00:00" }, { id: 2, completedAt: "2026-12-25T10:00:00" }, { id: 3, completedAt: "2026-12-24T09:00:00" }]).map((group) => [group.day, group.orders.map((order) => order.id)]), [["2026-12-25", [2]], ["2026-12-24", [1, 3]]]);
});
