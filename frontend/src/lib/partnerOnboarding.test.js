import test from "node:test";
import assert from "node:assert/strict";
import { buildingStage, checkStep, draftOf, EMPTY_ACCEPTANCE, joined, onboardingError, stepsFor, withoutBank } from "./partnerOnboarding.js";

const form = { ...EMPTY_ACCEPTANCE, legalName: "A", address: "B", city: "C", state: "D", pincode: "500081", accountHolder: "A", accountNumber: "000000123456", confirmAccountNumber: "000000123456", bankName: "B", ifsc: "TEST0123456", acceptedName: "Asha", acceptedTitle: "Director", signature: "data:image/png;base64,AA", password: "long-password", accepted: true };

test("each step stops at its first problem", () => {
  for (const step of ["terms", "company", "bank", "accept"]) assert.equal(checkStep(step, form, {}), null);
  assert.equal(checkStep("company", EMPTY_ACCEPTANCE, {}).field, "legalName");
  assert.equal(checkStep("company", { ...form, gstin: "36ABC" }, {}).field, "gstin");
  assert.equal(checkStep("bank", { ...form, confirmAccountNumber: "1" }, {}).field, "confirmAccountNumber");
  assert.equal(checkStep("accept", { ...form, accepted: false }, {}).field, "accepted");
  assert.equal(checkStep("accept", { ...form, signature: "" }, {}).field, "signature");
});

test("someone who can already sign in isn't asked for a password", () => {
  assert.equal(checkStep("accept", { ...form, password: "" }, {}).field, "password");
  assert.equal(checkStep("accept", { ...form, password: "" }, { hasLogin: true }), null);
});

test("server refusals are explained", () => {
  assert.match(onboardingError({ response: { data: { message: "invitation_invalid_or_expired" } } }, "x"), /expired/);
  assert.equal(onboardingError({}, "Try again."), "Try again.");
});

test("a partner who earns needs a PAN and a cheque photo, others don't", () => {
  assert.equal(checkStep("company", form, { ratePercent: 5 }).field, "pan");
  assert.equal(checkStep("company", { ...form, pan: "AABCU9603R" }, { ratePercent: 5 }), null);
  assert.equal(checkStep("bank", form, { bankRequired: true }).field, "cheque");
  assert.equal(checkStep("bank", { ...form, cheque: "data:" }, { bankRequired: true }), null);
});

test("the steps and the picture follow what is asked", () => {
  assert.deepEqual(stepsFor({}), ["terms", "company", "bank", "accept"]);
  assert.deepEqual(stepsFor({ bankKnown: true }), ["terms", "company", "accept"]);
  assert.deepEqual(["welcome", ...stepsFor({}), "done"].map(buildingStage), [0, 1, 2, 3, 4, 5]);
  assert.equal(joined(["A"]), "A"); assert.equal(joined(["A", "B", "C"]), "A, B and C");
});

test("skipping the bank clears it, and private details are never kept on the phone", () => {
  assert.equal(withoutBank(form).accountNumber, ""); assert.equal(withoutBank(form).legalName, "A");
  const kept = Object.keys(draftOf({ ...form, pan: "AABCU9603R", password: "secret-word" }));
  for (const key of ["pan", "accountNumber", "ifsc", "password", "signature", "cheque", "code"]) assert.ok(!kept.includes(key), key);
});
