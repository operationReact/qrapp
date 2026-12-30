import test from "node:test";
import assert from "node:assert/strict";
import { applyCartCheck, cartCheckLines, chargesMoreThanShown, isCartOutdated } from "./cartCheck.js";

const oats = { id: 38, lineKey: "38", name: "Healthy Oat Meal", price: 1, quantity: 1 };
const dosa = { id: 107, name: "Masala Dosa", price: "59.00", quantity: 2 };
const wrap = { id: 5, lineKey: "5|9", name: "Wrap", price: 75, quantity: 1, addonOptions: [{ id: 9 }] };

test("sends each line with its add-ons", () => {
  assert.deepEqual(cartCheckLines([dosa, wrap]), [{ itemId: 107, optionIds: [] }, { itemId: 5, optionIds: [9] }]);
});

test("an old ₹1 price becomes today's ₹50, and the change is reported", () => {
  const result = applyCartCheck([oats, dosa], [oats, dosa], [{ available: true, unitPrice: 50 }, { available: true, unitPrice: 59 }]);
  assert.equal(result.cart[0].price, 50);
  assert.equal(result.cart[1], dosa);
  assert.deepEqual(result.changes, [{ key: "38", name: "Healthy Oat Meal", from: 1, to: 50 }]);
});

test("a dish off the menu is marked, and comes back when it returns", () => {
  const gone = applyCartCheck([oats], [oats], [{ available: false, unitPrice: null }]);
  assert.equal(gone.cart[0].unavailable, true);
  assert.equal(gone.changes.length, 0);
  assert.equal(applyCartCheck(gone.cart, gone.cart, [{ available: true, unitPrice: 1 }]).cart[0].unavailable, false);
});

test("nothing changes for an up-to-date cart, a bad answer, or a line added meanwhile", () => {
  const cart = [dosa];
  assert.equal(applyCartCheck(cart, cart, [{ available: true, unitPrice: 59 }]).cart, cart);
  assert.equal(applyCartCheck(cart, cart, []).cart, cart);
  assert.equal(applyCartCheck([dosa, wrap], [dosa], [{ available: true, unitPrice: 60 }]).cart[1], wrap);
});

test("never opens a payment for more than the screen shows", () => {
  assert.equal(chargesMoreThanShown(5000, 1), true);
  assert.equal(chargesMoreThanShown(5000, 50), false);
  assert.equal(chargesMoreThanShown(4500, 50), false);
  assert.equal(chargesMoreThanShown(undefined, 50), false);
});

test("recognises an out-of-date cart", () => {
  assert.equal(isCartOutdated({ response: { data: { code: "PRICE_CHANGED" } } }), true);
  assert.equal(isCartOutdated({ response: { data: "Phone is required" } }), false);
});
