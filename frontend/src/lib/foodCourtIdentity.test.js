import test from "node:test";
import assert from "node:assert/strict";
import { freshLocation, operatorNameOf, placeOf, spotOf } from "./foodCourtIdentity.js";

test("the spot reads cleanly from the saved address", () => {
  assert.equal(spotOf({ name: "Meenakshi Towers", addressLine1: "block -B, floor 1", addressLine2: null }), "Block B, floor 1");
  assert.equal(spotOf({ addressLine1: "Tower A - Floor 2", addressLine2: " Gate 3 " }), "Tower A - Floor 2, Gate 3");
  assert.equal(spotOf({ addressLine1: "Plot 12-B" }), "Plot 12-B");
});
test("nothing is shown when nothing is saved, and the name isn't repeated", () => {
  assert.equal(spotOf({ name: "Mindspace", address: "", addressLine1: null }), "");
  assert.equal(spotOf({ name: "Mindspace", addressLine1: "mindspace" }), "");
  assert.equal(placeOf(null), "");
  assert.equal(operatorNameOf({ operatorName: "  " }), "");
});
test("the longer form adds landmark and city", () => {
  assert.equal(placeOf({ addressLine1: "Block B", landmark: "Near lift 2", city: "Hyderabad" }), "Block B, Near lift 2, Hyderabad");
});
test("fresh details win over remembered ones", () => {
  assert.equal(freshLocation({ id: "2" }, [{ id: 2, operatorName: "X" }]).operatorName, "X");
  assert.equal(freshLocation({ id: 9, name: "Old" }, []).name, "Old");
});
