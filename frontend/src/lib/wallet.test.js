import test from "node:test";
import assert from "node:assert/strict";
import { describe, suggestedAmount, topUpProblem, walletError, when } from "./wallet.js";

test("history reads in the customer's words", () => {
  assert.equal(describe({ type: "DEBIT", orderId: 9, orderNumber: "MEENAKSHI_TOWERS-20261224-0042" }).title, "Order #42");
  assert.deepEqual(describe({ type: "CREDIT", orderId: 9, orderNumber: "MT-20261224-7", status: "SUCCESS" }), { kind: "refund", title: "Refund for order #7", sign: "+" });
  assert.equal(describe({ type: "CREDIT", status: "SUCCESS" }).title, "Money added");
  assert.equal(describe({ type: "CREDIT", status: "FAILED", description: "Payment was returned to you" }).title, "Payment was returned to you");
  assert.equal(describe({ type: "CREDIT", status: "FAILED", description: "x" }).sign, "");
  assert.equal(describe({ type: "DEBIT" }).title, "Wallet payment");
});
test("top-up amounts are checked and suggested", () => {
  assert.match(topUpProblem("", 100), /100 or more/);
  assert.match(topUpProblem("99", 100), /100 or more/);
  assert.match(topUpProblem("100001", 100), /1,00,000/);
  assert.equal(topUpProblem("100", 100), null);
  assert.equal(suggestedAmount(undefined, 100), 500);
  assert.equal(suggestedAmount(43.5, 100), 100);
  assert.equal(suggestedAmount(231.2, 100), 240);
});
test("times are in India time", () => {
  const now = new Date("2026-12-24T11:00:00Z");
  assert.match(when("2026-12-24T10:43:00Z", now), /^Today, 4:13/);
  assert.match(when("2026-12-23T10:43:00Z", now), /^Yesterday/);
  assert.match(when("2026-12-01T10:43:00Z", now), /^1 Dec, /);
  assert.equal(when(null), "");
});
test("server faults are never shown raw", () => {
  assert.equal(walletError({ response: { status: 500, data: { message: "NullPointer" } } }, "Try again."), "Try again.");
  assert.equal(walletError({ response: { status: 400, data: { message: "Too low" } } }, "Try again."), "Too low");
});
