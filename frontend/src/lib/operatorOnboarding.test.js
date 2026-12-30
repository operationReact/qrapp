import test from "node:test";
import assert from "node:assert/strict";
import { addressOf, bankOf, detailsOf, draftOf, EMPTY_SIGNING, formFrom, gstFacts, passwordProblem, problemsOf, serverProblems, signingOf, suggestionParts, typeFrom } from "./operatorOnboarding.js";
import { EMPTY_INVITE, inviteProblem, operatorState, whatsAppLink } from "./operatorAdmin.js";
import { OPERATOR_TERMS_DRAFT } from "../content/operatorTermsDraft.js";

test("the examples in the agreement are realistic, add up, and are called examples", () => {
  const examples = [...OPERATOR_TERMS_DRAFT.matchAll(/^- (\w+): making cost Rs (\d+), expected profit (\d+)%\. The Operator's profit is Rs (\d+)\. The final amount credited to the Operator is Rs (\d+)\.$/gm)].map(found => [found[1], ...found.slice(2).map(Number)]);
  assert.deepEqual(examples.map(([name, cost, percent]) => [name, cost, percent]), [["Tea", 6, 50], ["Meals", 60, 35], ["Biryani", 70, 40]]);
  for (const [, cost, percent, profit, credited] of examples) { assert.equal(cost * percent / 100, profit); assert.equal(cost + profit, credited); }
  assert.match(OPERATOR_TERMS_DRAFT, /The figures below are examples only/); assert.match(OPERATOR_TERMS_DRAFT, /50 x Rs 9 = Rs 450/); assert.match(OPERATOR_TERMS_DRAFT, /Menu prices at the Food Court must remain reasonable/); assert.match(OPERATOR_TERMS_DRAFT, /- Realistic Making Cost: [\s\S]*- Realistic profit: /);
});
test("the agreement never tells an operator our rates, and can be printed", () => {
  assert.doesNotMatch(OPERATOR_TERMS_DRAFT, /\b(7|10|17|18|5)\s?%/);
  assert.match(OPERATOR_TERMS_DRAFT, /^[\x20-\x7E\n]+$/);
});
test("the agreement covers party orders and the share of our products, and its parts are numbered in order", () => {
  const parts = [...OPERATOR_TERMS_DRAFT.matchAll(/^(\d+)\. (.+)$/gm)];
  assert.deepEqual(parts.map(part => Number(part[1])), parts.map((_, n) => n + 1));
  assert.match(OPERATOR_TERMS_DRAFT, /The profit share is not a fixed percentage\. Bro & Bro determines it for each product/); assert.match(OPERATOR_TERMS_DRAFT, /accepts a party order, it shall prepare the complete order and deliver it on time/); assert.doesNotMatch(OPERATOR_TERMS_DRAFT, /consequence|penalt/i);
  assert.match(OPERATOR_TERMS_DRAFT, /decided, managed and funded in full by Bro & Bro\.\n- The Operator bears no part of the cost/);
  for (const title of [/^Promotional Offers and Milestone Rewards$/, /^Party Orders$/, /^Bro & Bro Exclusive Products$/, /^Priority of the Operator's Menu$/, /^What You See Is What You Get/]) assert.ok(parts.some(part => title.test(part[2])));
});
test("each business day is paid one day after the gateway settles, on approved channels only", () => {
  assert.match(OPERATOR_TERMS_DRAFT, /They are not held for a weekly or monthly cycle/); assert.match(OPERATOR_TERMS_DRAFT, /Timely payout is the responsibility of Bro & Bro/); assert.match(OPERATOR_TERMS_DRAFT, /"Making Cost" means the estimated cost/);
  assert.match(OPERATOR_TERMS_DRAFT, /through the QR code approved by Bro & Bro/); assert.match(OPERATOR_TERMS_DRAFT, /They are examples only and are not the actual products/); assert.equal(EMPTY_INVITE.settlementCycle, "DAILY");
});
test("service, dress, hygiene and branding are mandatory", () => {
  const part = OPERATOR_TERMS_DRAFT.split(/\n\n(?=\d+\. )/).find(text => /^\d+\. Service, Staff Conduct and Brand Standards\n/.test(text));
  for (const need of [/shall be strictly followed at all times/, /respect and courtesy/, /speak politely/, /proper and presentable attire/, /wear a head cap/, /personal hygiene/, /proper Bro & Bro branding/]) assert.match(part, need);
});
test("the agreement is written formally: no conversation, and every point starts with a capital and ends with a full stop", () => {
  assert.doesNotMatch(OPERATOR_TERMS_DRAFT.replace("What You See Is What You Get", ""), /\b(you|your|we|us|our|ours)\b/i);
  for (const [, point] of OPERATOR_TERMS_DRAFT.matchAll(/^- (.+)$/gm)) assert.match(point, /^["A-Z].*\.$/, point);
});
test("the business page says everything to correct at once, and what is wrong with a number", () => {
  assert.deepEqual(Object.keys(problemsOf("business", EMPTY_SIGNING)), ["legalName", "businessType", "addressLine", "pincode", "city", "state", "fssai", "gstin"]);
  const form = { ...EMPTY_SIGNING, legalName: " Spicy  treatz pvt ltd ", businessType: typeFrom("Spicy treatz pvt ltd"), addressLine: "Plot 14", city: "Hyderabad", state: "Telangana", pincode: "500081", fssai: "12345678901234", gstin: "J77727288W8282" };
  assert.deepEqual(problemsOf("business", form), { gstin: "A GSTIN has 15 characters. This one has 14." });
  assert.deepEqual(problemsOf("business", { ...form, hasGst: false, hasFssai: false }), {}); assert.equal(detailsOf({ ...form, hasGst: false }).gstin, "");
  assert.equal(addressOf(form), "Plot 14, Hyderabad, Telangana 500081"); assert.equal(signingOf(form).legalName, "Spicy treatz pvt ltd"); assert.equal(typeFrom("Sample Foods LLP"), "LLP"); assert.equal(typeFrom("Sample Foods"), "");
  assert.deepEqual(gstFacts("36ABCDE1234F1Z5"), { state: "Telangana", pan: "ABCDE1234F" }); assert.equal(gstFacts("36ABC"), null); assert.equal(bankOf("HDFC0123456"), "HDFC Bank");
  assert.deepEqual(serverProblems({ response: { data: { fields: { city: "letters" } } } }), { city: "Use English letters and numbers here." }); assert.equal(serverProblems({}), null);
});
test("the form opens with what we know, and remembers a licence they left out", () => {
  const fresh = formFrom({ legalName: "Sample Pvt Ltd", city: null }, "Ravi"); assert.deepEqual([fresh.businessType, fresh.hasGst, fresh.hasFssai, fresh.city, fresh.acceptedName], ["PRIVATE_LIMITED", true, true, "", "Ravi"]);
  const again = formFrom({ legalName: "Sample", businessType: "LLP", fssai: "12345678901234" }); assert.deepEqual([again.businessType, again.hasGst, again.hasFssai], ["LLP", false, true]);
});
test("a bank account already given may be left empty", () => {
  assert.equal(Object.keys(problemsOf("bank", EMPTY_SIGNING, {})).length, 4);
  assert.deepEqual(problemsOf("bank", EMPTY_SIGNING, { bankEnding: "3456" }), {});
  assert.ok(problemsOf("bank", { ...EMPTY_SIGNING, accountNumber: "123456" }, { bankEnding: "3456" }).accountHolder);
  assert.ok(!Object.keys(draftOf({ ...EMPTY_SIGNING, legalName: "A", accountNumber: "123456" })).some(key => /account|bank|ifsc|signature/i.test(key)));
});
test("passwords", () => { assert.equal(passwordProblem("short", "short")[0], "password"); assert.equal(passwordProblem("long enough words", "other")[0], "again"); assert.equal(passwordProblem("long enough words", "long enough words"), null); });
test("where an operator stands and whose turn it is", () => {
  const now = Date.parse("2026-12-29T00:00:00Z"), row = { status: "INVITED", online: true, contactName: "Ravi S", emailStatus: "EMAIL_ACCEPTED", inviteExpiresAt: "2027-01-05T00:00:00Z", activationExpiresAt: "2027-01-05T00:00:00Z" };
  const at = more => { const state = operatorState({ ...row, ...more }, now); return [state.stage, state.ours]; };
  assert.deepEqual([at({}), at({ openedAt: "2026-12-28T00:00:00Z" }), at({ status: "SUBMITTED" }), at({ status: "APPROVED" }), at({ status: "ACTIVE" })], [["invited", false], ["opened", false], ["signed", true], ["approved", false], ["live", false]]);
  assert.deepEqual([at({ inviteExpiresAt: "2026-12-01T00:00:00Z" }), at({ emailStatus: "EMAIL_REJECTED" }), at({ online: false }), at({ status: "CHANGES_REQUIRED", reviewNote: "x" })], [["expired", true], ["invited", true], ["expired", true], ["fix", false]]);
});
test("a suggestion is our turn until we reply, and points at a numbered part", () => {
  const now = Date.parse("2026-12-30T00:00:00Z"), row = { status: "INVITED", online: true, contactName: "Ravi S", inviteExpiresAt: "2027-02-28T00:00:00Z", openedAt: "2026-12-29T00:00:00Z" };
  assert.deepEqual([operatorState({ ...row, suggestionsAt: "2026-12-29T01:00:00Z" }, now), operatorState({ ...row, openedAt: null, answeredAt: "2026-12-29T02:00:00Z" }, now)].map(state => [state.stage, state.label, state.ours]), [["asked", "Suggestions", true], ["invited", "Replied", false]]);
  assert.equal(operatorState({ ...row, status: "REVOKED", suggestionsAt: "x" }, now).stage, "off");
  const parts = suggestionParts(OPERATOR_TERMS_DRAFT); assert.equal(parts.length, 25); assert.equal(parts[7].heading, "8. Approved Payout"); assert.ok(OPERATOR_TERMS_DRAFT.includes(`${parts[7].heading}\n${parts[7].text}`));
});
test("an invitation needs a food court, and a person, and no percentage", () => {
  const form = { ...EMPTY_INVITE, locationId: "1", businessName: "A", contactName: "B", email: "a@b.in", phone: "+91 98765 43210" };
  assert.equal(inviteProblem(form), null); assert.equal(inviteProblem(EMPTY_INVITE).field, "locationId"); assert.equal(inviteProblem({ ...form, phone: "123" }).field, "phone");
  for (const key of ["platformCommission", "spaceCommission"]) assert.equal(key in form, false, "No percentage is agreed with an operator");
  assert.match(whatsAppLink("9876543210", "hi"), /wa\.me\/919876543210/);
});
