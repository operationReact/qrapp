import test from "node:test";
import assert from "node:assert/strict";
import { EMPTY_PARTNER, addEmails, assignmentProblem, assignmentText, commissionProblem, commissionWords, goodEmail, isPartnerOn, locationChoices, nextStep, onboardingState, partnerBody, partnerError, partnerFacts, partnerProblem } from "./partnerAdmin.js";

const link = (id, locationId, status = "ACTIVE", extra = {}) => ({ id, locationId, status, relationshipType: "PRIMARY", effectiveFrom: "2026-12-03", ...extra });

test("only open locations this partner doesn't have can be added", () => {
  const { mine, open, past } = locationChoices([{ id: 2, active: true, partnerId: 1 }, { id: 3, active: true }, { id: 4, active: false }, { id: 5, active: true, partnerId: 9, partnerName: "Cyber Towers" }], [link(1, 2), link(2, 3, "INACTIVE")], 1);
  assert.deepEqual([mine.map(l => l.id), open.map(l => l.id), past.map(l => l.id)], [[1], [3, 5], [2]]);
  assert.deepEqual(open.map(l => l.otherMain), [null, "Cyber Towers"]);
});

test("a second main partner and a backwards date are caught before saving", () => {
  assert.match(assignmentProblem({ type: "PRIMARY", otherMain: "Cyber Towers" }), /Cyber Towers/);
  assert.equal(assignmentProblem({ type: "SECONDARY", otherMain: "Cyber Towers" }), null);
  assert.match(assignmentProblem({ type: "PRIMARY", to: "2026-12-01" }, "2026-12-23"), /end date/);
  assert.equal(assignmentProblem({ type: "PRIMARY", from: "2026-12-01", to: "2026-12-05" }, "2026-12-23"), null);
});

test("assignments read as a sentence", () => {
  assert.equal(assignmentText(link(1, 2), "2026-12-23"), "Main partner since 3 Dec 2026");
  assert.equal(assignmentText(link(1, 2, "ACTIVE", { relationshipType: "SECONDARY", effectiveFrom: "2027-01-01", effectiveTo: "2027-03-31" }), "2026-12-23"), "Additional partner from 1 Jan 2027 until 31 Mar 2027");
});

test("server codes become plain words", () => {
  assert.match(partnerError({ response: { status: 409, data: "location_primary_partner_exists" } }, "x"), /main partner/);
  assert.match(partnerError({ response: { status: 403, data: { message: "Access Denied" } } }, "x"), /super admin/);
  assert.equal(partnerError({ response: { status: 500, data: { message: "SQLException" } } }, "Try again."), "Try again.");
});

test("the form stops at the first problem and never sends back a stand-in logo", () => {
  const good = { ...EMPTY_PARTNER, displayName: "A", legalName: "A Pvt", primaryContactName: "B", primaryContactPhone: "9876543210", primaryContactEmail: "a@b.in" };
  assert.equal(partnerProblem(EMPTY_PARTNER).field, "displayName");
  assert.equal(partnerProblem(good), null);
  assert.equal(partnerProblem({ ...good, gstin: "36ABC" }).field, "gstin");
  const body = partnerBody({ ...good, logoUrl: "/stand-in.png", displayName: " A " }, { storedLogoUrl: null, country: "India" });
  assert.deepEqual([body.logoUrl, body.displayName, body.country, body.gstRegistered], ["", "A", "India", false]);
});

test("empty details are named once instead of listed as rows", () => {
  const { filled, missing } = partnerFacts({ legalName: "URBAN WRK", primaryContactPhone: "9123456789", city: "Hyderabad" });
  assert.deepEqual(filled.map(([label]) => label), ["Phone", "Company", "Address"]);
  assert.deepEqual(missing, ["GSTIN", "PAN", "bank account"]);
});

test("a new partner can be added before the registered name is known", () => {
  const form = { ...EMPTY_PARTNER, displayName: "Fixture", primaryContactName: "B", primaryContactPhone: "9876543210", primaryContactEmail: "a@b.in" };
  assert.equal(partnerProblem(form), null);
  assert.equal(partnerBody(form).legalName, "Fixture");
});

test("commission must be typed, and zero means none", () => {
  assert.ok(commissionProblem(""));
  assert.ok(commissionProblem("101"));
  assert.ok(commissionProblem("5.123"));
  assert.equal(commissionProblem("0"), null);
  assert.equal(commissionProblem("12.5"), null);
  assert.equal(commissionWords(null), "No commission");
  assert.match(commissionWords("10.0000", "NET_SALES"), /^10% of the amount paid/);
});

test("onboarding state follows the invitation", () => {
  const sent = { status: "INVITED", emailState: "SENT", email: "a@b.in", expiresAt: "2026-12-30T10:00:00Z" }, signed = { status: "COMPLETED", acceptedName: "Asha", acceptedAt: "2026-12-24T10:00:00Z", needed: ["company", "signer"], checks: ["company"] };
  const key = value => onboardingState(value).key;
  assert.deepEqual([key(null), key(sent), key({ ...sent, openedAt: "2026-12-24T10:00:00Z" }), key({ ...sent, expired: true }), key({ ...sent, emailState: "FAILED" })], ["new", "invited", "opened", "expired", "unsent"]);
  assert.deepEqual([key(signed), key({ ...signed, checks: ["signer", "company"] }), key({ ...signed, approvedAt: "2026-12-25T10:00:00Z" })], ["signed", "checked", "live"]);
});

test("copied emails can be typed or pasted with commas, and a wrong one is caught", () => {
  assert.deepEqual(addEmails(["a@b.in"], "C@d.in, a@b.in;e@f.in\n , "), ["a@b.in", "c@d.in", "e@f.in"]);
  assert.deepEqual(["a@b.in", "a.b+c@d-e.co.in", "a@b", "a b@c.in", "a@@b.in", "@b.in"].map(goodEmail), [true, true, false, false, false, false]);
});

test("each partner in the list says what happens next and whose turn it is", () => {
  const partner = { status: "ACTIVE", locationCount: 2, primaryContactName: "Asha Rao" }, now = Date.parse("2026-12-28T10:00:00Z");
  const sent = { status: "INVITED", emailState: "SENT", expiresAt: "2026-12-31T09:00:00Z" }, signed = { status: "COMPLETED", needed: ["company", "signer"], checks: ["company"] };
  const say = (row, more) => { const { stage, ours, text } = nextStep({ ...partner, ...more }, row, now); return [stage, ours, text]; };
  assert.deepEqual(say(undefined), ["new", true, "Send the invitation"]);
  assert.deepEqual(say(undefined, { locationCount: 0 }), ["new", true, "Give them a location"]);
  assert.deepEqual(say(sent), ["invited", false, "Waiting for Asha to open it, 3 days left"]);
  assert.deepEqual(say({ ...sent, openedAt: "x", expiresAt: "2026-12-28T12:00:00Z" }), ["opened", false, "Waiting for Asha to sign, last day"]);
  assert.deepEqual(say({ ...sent, expired: true }), ["invited", true, "Link expired. Send it again"]);
  assert.deepEqual(say(signed), ["signed", true, "1 detail to check"]);
  assert.deepEqual(say({ ...signed, checks: ["company", "signer"] }), ["checked", false, "Waiting for the food court to open"]);
  assert.deepEqual(say({ ...signed, approvedAt: "x" }), ["live", false, "2 locations"]);
  assert.deepEqual(say(signed, { status: "INACTIVE" }), ["off", false, "Turned off"]);
  assert.deepEqual(partnerFacts({}, false).missing, ["address", "GSTIN"].sort((a) => a === "address" ? -1 : 1));
});

test("the Control Center counts only partners that are on", () => {
  const partners = ["ACTIVE", "INACTIVE", "ACTIVE", "INACTIVE", "INACTIVE"].map((status, id) => ({ id, status }));
  assert.equal(partners.filter(isPartnerOn).length, 2);
});
