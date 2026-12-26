import test from "node:test";
import assert from "node:assert/strict";
import { isHidden, keyboardHeight } from "./mobileKeyboard.js";

test("the keyboard is told from the height alone, and small browser bars don't count", () => {
  assert.equal(keyboardHeight(844, 500), 344);
  assert.equal(keyboardHeight(844, 780), 0);
  assert.equal(keyboardHeight(500, 844), 0);
});

test("a field needs help only when it is out of sight", () => {
  const seen = { offsetTop: 100, height: 400 };
  assert.equal(isHidden({ top: 200, bottom: 250 }, seen), false);
  assert.equal(isHidden({ top: 90, bottom: 140 }, seen), true);
  assert.equal(isHidden({ top: 470, bottom: 520 }, seen), true);
});
