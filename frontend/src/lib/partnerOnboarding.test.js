import test from "node:test";
import assert from "node:assert/strict";
import { checkStep, draftOf, EMPTY_ACCEPTANCE, joined, onboardingError, stepsFor, themeOf } from "./partnerOnboarding.js";

const form = { ...EMPTY_ACCEPTANCE, legalName: "A", address: "B", city: "C", state: "D", pincode: "500081", accountHolder: "A", accountNumber: "000000123456", confirmAccountNumber: "000000123456", bankName: "B", ifsc: "TEST0123456", acceptedName: "Asha", acceptedTitle: "Director", signature: "data:image/png;base64,AA", accepted: true };

test("each step stops at its first problem", () => {
  for (const step of ["terms", "company", "bank", "accept"]) assert.equal(checkStep(step, form, {}), null);
  assert.equal(checkStep("company", EMPTY_ACCEPTANCE, {}).field, "legalName");
  assert.equal(checkStep("company", { ...form, gstin: "36ABC" }, {}).field, "gstin");
  assert.equal(checkStep("bank", { ...form, confirmAccountNumber: "1" }, {}).field, "confirmAccountNumber");
  assert.equal(checkStep("accept", { ...form, accepted: false }, {}).field, "accepted");
  assert.equal(checkStep("accept", { ...form, signature: "" }, {}).field, "signature");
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
  assert.deepEqual(stepsFor({ bankRequired: true }), ["terms", "company", "bank", "accept"]);
  assert.deepEqual(stepsFor({}), ["terms", "company", "accept"], "no money, no bank page");
  assert.deepEqual(themeOf({ partnerName: "A", logoUrl: "x.png", art: { ratio: "3.600", colours: ["#1", "#2", "#3", "#4"] } }), { name: "A", logo: "x.png", ratio: 3.6, main: "#1", accent: "#2", dark: "#3", board: "#4" });
  assert.deepEqual(themeOf({ partnerName: "A" }), { name: "A", logo: null });
  assert.equal(joined(["A"]), "A"); assert.equal(joined(["A", "B", "C"]), "A, B and C");
});

test("private details are never kept on the phone", () => {
  const kept = Object.keys(draftOf({ ...form, pan: "AABCU9603R" }));
  for (const key of ["pan", "accountNumber", "ifsc", "signature", "cheque", "code"]) assert.ok(!kept.includes(key), key);
});
