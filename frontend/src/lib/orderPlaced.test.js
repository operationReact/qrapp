import test from "node:test";
import assert from "node:assert/strict";
import { canCancel, headline, paymentLine, statusOf, stepsOf } from "./orderPlaced.js";

const stall = { paymentMethod: "PAY_AT_STALL" }, order = { id: 4, status: "ORDER_PLACED", paid: false, total: 240, items: [{ name: "Masala Dosa", quantity: 2 }] };

test("the page never says food is being made before the kitchen starts", () => {
  assert.equal(statusOf(null, stall), "ORDER_PLACED");
  assert.doesNotMatch(headline(null, stall).join(" "), /cooking|preparing/i);
  assert.match(headline({ ...order, status: "PREPARING" }, stall)[0], /cooking/);
  assert.match(headline({ ...order, status: "PREPARING", items: [{ name: "Chips", quantity: 1, packed: true }] }, stall)[0], /Making/);
});

test("money: what is due at the stall, what is paid, what is not confirmed yet", () => {
  assert.deepEqual([paymentLine(order, stall).title, paymentLine(order, stall).due], ["Pay ₹240 at the stall", true]);
  assert.equal(paymentLine({ ...order, paid: true }, stall).title, "₹240 paid");
  assert.equal(paymentLine(null, { paymentMethod: "WALLET" }).title, "Paid");
  assert.match(paymentLine(order, { paymentMethod: "RAZORPAY" }).note, /being confirmed/);
  assert.match(headline({ ...order, status: "CANCELLED" }, stall)[1], /not charged/);
});

test("cancelling is offered only until the kitchen starts, and never while an online payment is unconfirmed", () => {
  assert.equal(canCancel(order, stall), true);
  assert.equal(canCancel({ ...order, status: "PREPARING" }, stall), false);
  assert.equal(canCancel(order, { paymentMethod: "RAZORPAY" }), false);
  assert.equal(canCancel({ ...order, paid: true }, { paymentMethod: "RAZORPAY" }), true);
  assert.equal(canCancel(null, stall), false);
});

test("a pre-order has its own first step", () => {
  assert.deepEqual(stepsOf(null, { preOrder: true }).steps.map((step) => step.label), ["Sent", "Confirmed", "Cooking", "Ready"]);
  assert.equal(stepsOf({ ...order, status: "READY" }, { preOrder: true }).now, 3);
  assert.equal(stepsOf(order, stall).now, 0);
});
