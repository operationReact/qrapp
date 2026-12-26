import test from "node:test";
import assert from "node:assert/strict";
import { activeFirst, byDay, canReorder, dishesAgain, favouriteOf, inFilter, isDue, nowLine, paymentLine, progressOf, refundDetails, refundOf, refundsWaiting, statusLabel, statusOf } from "./orderHistory.js";

const order = (id, status, extra = {}) => ({ id, status, createdAt: `2026-12-2${id}T10:00:00`, total: 110, paymentStatus: "PAID", paymentMethod: "RAZORPAY", items: [{ itemId: id, name: "Masala Dosa", quantity: 1 }], ...extra });

test("every status is in exactly one filter besides All, and ready orders come first", () => {
  for (const status of ["PRE_ORDERED", "ORDER_PLACED", "ACKNOWLEDGED", "PREPARING", "READY", "COMPLETED", "CANCELLED"]) assert.equal(["ACTIVE", "COMPLETED", "CANCELLED"].filter((filter) => inFilter(order(1, status), filter)).length, 1, status);
  assert.deepEqual(activeFirst([order(1, "PRE_ORDERED"), order(2, "ORDER_PLACED"), order(3, "READY"), order(4, "PREPARING")]).map(({ id }) => id), [3, 4, 2, 1]);
});

test("only an unpaid stall order that is still open is money to hand over", () => {
  const stall = { paymentStatus: "PENDING", paymentMethod: "PAY_AT_STALL" };
  assert.equal(isDue(order(1, "READY", stall)), true);
  assert.equal(isDue(order(1, "CANCELLED", stall)), false);
  assert.equal(isDue(order(1, "READY", { paymentStatus: "PENDING" })), false);
  assert.equal(paymentLine(order(1, "ORDER_PLACED", { paymentStatus: "PENDING" })), "Not paid");
  assert.equal(paymentLine(order(1, "ORDER_PLACED", { paymentStatus: "FAILED" })), "Payment failed");
  assert.equal(paymentLine(order(1, "CANCELLED", stall)), "Not paid");
});

test("an online payment that never finished is not an order the kitchen has", () => {
  const unpaid = { paymentStatus: "PENDING" };
  for (const [status, extra, seen] of [["ORDER_PLACED", unpaid, "UNPAID"], ["PRE_ORDERED", { ...unpaid, paymentMethod: "PHONEPE" }, "UNPAID"], ["ORDER_PLACED", {}, "ORDER_PLACED"], ["ORDER_PLACED", { ...unpaid, paymentMethod: "PAY_AT_STALL" }, "ORDER_PLACED"], ["PREPARING", unpaid, "PREPARING"], ["CANCELLED", unpaid, "CANCELLED"]]) assert.equal(statusOf(order(1, status, extra)), seen);
  assert.equal(nowLine(order(1, "ORDER_PLACED", unpaid)), "Payment not finished");
  assert.deepEqual(activeFirst([order(2, "ORDER_PLACED", unpaid), order(1, "ORDER_PLACED")]).map(({ id }) => id), [1, 2]);
});

test("a cancelled order says where its money is", () => {
  assert.match(refundOf(order(1, "CANCELLED", { refundStatus: "PENDING" })).line, /₹110 is on its way to your bank/);
  assert.match(refundOf(order(1, "CANCELLED", { refundStatus: "REFUNDED", paymentMethod: "WALLET" })).line, /back in your wallet/);
  assert.match(refundOf(order(1, "CANCELLED", { refundStatus: "MANUAL_REQUIRED", paymentMethod: "PAY_AT_STALL" })).line, /stall team/);
  assert.match(refundOf(order(1, "CANCELLED", { refundStatus: "NOT_REQUIRED" })).line, /no refund is due/);
  assert.equal(refundOf(order(1, "COMPLETED", { refundStatus: "PENDING" })), null);
  assert.deepEqual(refundDetails(order(1, "CANCELLED", { refundStatus: "PENDING", refunds: [{ providerRefundId: "rf_1", paymentMethod: "upi" }], cancelReason: "Changed my mind" })).map(([label]) => label), ["Refund to", "Refund ID", "Paid with", "Bank reference (RRN)", "Reason"]);
});

test("days, steps and words", () => {
  const now = new Date("2026-12-26T12:00:00");
  assert.deepEqual(byDay([order(6, "COMPLETED"), order(5, "COMPLETED"), order(5, "CANCELLED"), order(2, "COMPLETED")], now).map(({ day, orders }) => [day, orders.length]), [["Today", 1], ["Yesterday", 2], ["Tuesday, 22 Dec", 1]]);
  assert.deepEqual(progressOf(order(1, "ORDER_PLACED", { preOrder: true })).steps.map((step) => step.label), ["Sent", "Confirmed", "Cooking", "Ready"]);
  assert.equal(statusLabel(order(1, "PREPARING", { items: [{ name: "Chips", quantity: 1 }] })), "Being made");
});

test("dishes to have again: collected before, served now, at today's price, once each", () => {
  const menu = [{ id: 1, price: 95 }, { id: 2, price: 20, off: true }];
  const dishes = dishesAgain([order(1, "COMPLETED"), { ...order(3, "COMPLETED"), items: [{ itemId: 1 }, { itemId: 2 }, { itemId: 9 }] }, order(2, "CANCELLED")], menu, (item) => !item.off);
  assert.deepEqual(dishes.map(({ dish }) => [dish.id, dish.price]), [[1, 95]]);
  assert.equal(canReorder(order(1, "COMPLETED", { preOrder: true })), false);
});

test("the summaries: a favourite needs two orders, and only money still on its way is waiting", () => {
  assert.equal(favouriteOf([order(1, "COMPLETED")]), null);
  assert.deepEqual(favouriteOf([order(1, "COMPLETED"), order(2, "COMPLETED")]), { name: "Masala Dosa", count: 2 });
  assert.equal(refundsWaiting([order(1, "CANCELLED", { refundStatus: "PENDING" }), order(2, "CANCELLED", { refundStatus: "REFUNDED" }), order(3, "CANCELLED", { refundStatus: "NOT_REQUIRED" })]), 110);
});
