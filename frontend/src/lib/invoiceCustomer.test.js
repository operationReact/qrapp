import test from "node:test";
import assert from "node:assert/strict";
import { customerToForm, emptyCustomer, formToCustomer, isCustomerValid, withGstin } from "./invoiceCustomer.js";

const saved = { id: 1, name: "Acme", phone: null, email: null, gstin: "36ABCDE1234F1Z5", address: "Madhapur", placeOfSupply: "Hyderabad", placeOfSupplyStateCode: "36" };

test("a saved customer fills the form and comes back unchanged", () => {
  const form = customerToForm(saved);
  assert.equal(form.placeOfSupplyState, "Telangana");
  assert.deepEqual({ id: 1, ...formToCustomer(form) }, saved);
});

test("a complete GSTIN fills an empty state but never replaces a chosen one", () => {
  assert.equal(withGstin(emptyCustomer(), " 36abcde1234f1z5 ").placeOfSupplyState, "Telangana");
  assert.equal(withGstin(emptyCustomer(), "36ABC").placeOfSupplyState, "");
  assert.equal(withGstin({ ...emptyCustomer(), placeOfSupplyState: "Karnataka" }, "36ABCDE1234F1Z5").placeOfSupplyState, "Karnataka");
});

test("name is required and GSTIN is optional but must be valid", () => {
  assert.equal(isCustomerValid(emptyCustomer()), false);
  assert.equal(isCustomerValid({ ...emptyCustomer(), customerName: "A" }), true);
  assert.equal(isCustomerValid({ ...emptyCustomer(), customerName: "A", customerGstin: "36" }), false);
});
