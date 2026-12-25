import test from "node:test";
import assert from "node:assert/strict";
import { searchHints } from "./searchHints.js";
const of = (...names) => names.map((name) => ({ name }));

test("hints mix dishes and categories from the menu", () => {
  assert.deepEqual(searchHints(of("Jeera Rice", "Chapathi Combo", "Mini Meals"), of("Pasta", "Juice")), ["Jeera Rice", "Chapathi Combo", "Pasta", "Mini Meals", "Juice"]);
});
test("no repeats, blanks or names too long for the bar, and at most eight", () => {
  assert.deepEqual(searchHints(of(" Juice ", "", "Protein Bhara Kebab with a particularly long name"), of("juice", null)), ["Juice"]);
  assert.equal(searchHints(of(..."abcdefghijkl"), of("Pasta")).length, 8);
});
test("an empty or missing menu gives no hints", () => {
  assert.deepEqual(searchHints(), []);
  assert.deepEqual(searchHints([null], [undefined]), []);
});
