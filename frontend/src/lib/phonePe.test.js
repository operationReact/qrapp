import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canUsePhonePe, clearPhonePeCheckout, isPhonePeUrl, nextPollDelay, openPhonePe, readPhonePeCheckout, returnOutcome } from "./phonePe.js";

function fakeWindow() {
  const data = new Map();
  const win = {
    opened: null,
    localStorage: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) },
    location: { assign: (url) => { win.opened = url; } },
  };
  return win;
}

test("only opens PhonePe's own secure pages", () => {
  assert.ok(isPhonePeUrl("https://mercury-t2.phonepe.com/transact/x"));
  for (const bad of ["http://phonepe.com/x", "https://phonepe.com.evil.in/x", "https://evilphonepe.com", "javascript:alert(1)", "", null]) {
    assert.equal(isPhonePeUrl(bad), false, String(bad));
  }
  const win = fakeWindow();
  assert.throws(() => openPhonePe({ reference: "BBO-1", redirectUrl: "https://evil.in" }, {}, win));
  assert.equal(win.opened, null);
});

test("remembers the checkout only for the matching payment", () => {
  const win = fakeWindow();
  openPhonePe({ reference: "BBO-1", redirectUrl: "https://mercury.phonepe.com/x" }, { kind: "CART" }, win);
  assert.equal(win.opened, "https://mercury.phonepe.com/x");
  assert.equal(readPhonePeCheckout("BBO-1", win.localStorage).kind, "CART");
  assert.equal(readPhonePeCheckout("BBO-2", win.localStorage), null);
  clearPhonePeCheckout(win.localStorage);
  assert.equal(readPhonePeCheckout("BBO-1", win.localStorage), null);
});

test("shows success only when the server says the money arrived", () => {
  assert.equal(returnOutcome(null), "checking");
  assert.equal(returnOutcome({ state: "PENDING" }), "checking");
  assert.equal(returnOutcome({ state: "COMPLETED" }), "paid");
  assert.equal(returnOutcome({ state: "COMPLETED", orderCancelled: true }), "refunding");
  assert.equal(returnOutcome({ state: "FAILED" }), "failed");
  assert.equal(returnOutcome({ state: "REVIEW" }), "review");
});

test("polling slows down and stops", () => {
  let total = 0, attempt = 0, delay;
  while ((delay = nextPollDelay(attempt++)) !== null) total += delay;
  assert.ok(total >= 150000 && total <= 240000);
});

test("is hidden inside the iOS app shell", () => {
  assert.equal(canUsePhonePe({ Capacitor: { isNativePlatform: () => true } }), false);
  assert.equal(canUsePhonePe({}), true);
});

test("every checkout offers PhonePe only when the location has it on", () => {
  for (const path of ["../routes/cart.jsx", "../components/CustomerPreOrderDialog.jsx", "../components/wallet/AddMoneyForm.jsx"]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.match(source, /paymentConfig\??\.phonepeEnabled/, path);
    assert.match(source, /canUsePhonePe\(\)/, path);
    assert.match(source, /openPhonePe\(/, path);
  }
});
