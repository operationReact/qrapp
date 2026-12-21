import test from "node:test";
import assert from "node:assert/strict";
import { getMarginTone, getMarginClass } from "./menuMargin.js";

test("all positive margins are green, even below the previous 25% threshold", () => {
  for (const [price,cost] of [[50,40],[40,20],[1,.5],[100,99.99],[10,0]]) {
    const margin = (price-cost)/price*100;
    assert.equal(getMarginTone(margin), "profit");
    assert.match(getMarginClass(margin), /emerald/);
  }
});
test("break-even is neutral and genuine losses are red", () => {
  assert.equal(getMarginTone(0), "even");
  assert.match(getMarginClass(0), /zinc/);
  assert.equal(getMarginTone(-25), "loss");
  assert.match(getMarginClass(-25), /red/);
  for (const x of [null, undefined, NaN, Infinity]) assert.equal(getMarginTone(x), "unknown");
});
