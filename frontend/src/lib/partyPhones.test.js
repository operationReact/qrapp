import test from "node:test";
import assert from "node:assert/strict";
import { isPhone, phonesReady, spaced, tenDigits } from "./partyPhones.js";

test("a number is understood however it is typed", () => {
  for (const typed of ["9000011111", "+91 90000 11111", "090000-11111", "91 9000011111"]) assert.equal(tenDigits(typed), "9000011111");
  assert.equal(spaced("9000011111"), "90000 11111");
  for (const wrong of ["", null, "12345", "90000111112", "0000011111"]) assert.equal(isPhone(wrong), false);
});
test("the second number is optional but must be a different, real one", () => {
  assert.equal(phonesReady("9000011111", ""), true);
  assert.equal(phonesReady("9000011111", "9000022222"), true);
  for (const [a, b] of [["", "9000022222"], ["9000011111", "900"], ["9000011111", "+91 9000011111"]]) assert.equal(phonesReady(a, b), false);
});
