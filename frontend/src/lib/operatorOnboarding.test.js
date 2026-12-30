import test from "node:test";
import assert from "node:assert/strict";
import { checkStep, DISHES, draftOf, EMPTY_SIGNING, operatorPay, passwordProblem, rupees } from "./operatorOnboarding.js";
import { EMPTY_INVITE, inviteProblem, operatorState, whatsAppLink } from "./operatorAdmin.js";
import { OPERATOR_TERMS_DRAFT } from "../content/operatorTermsDraft.js";

test("an operator is credited the making cost and the profit they expect", () => {
  assert.deepEqual(operatorPay(20, 100), { making: 20, profit: 20, credited: 40 });
  assert.deepEqual(operatorPay(80, 25), { making: 80, profit: 20, credited: 100 });
  assert.equal(operatorPay(35, 15).credited, 40.25);
  assert.equal(rupees(40), "₹40"); assert.equal(rupees(40.25), "₹40.25"); assert.equal(rupees(2000), "₹2,000");
});
test("the examples in the agreement are the ones on the page, and add up", () => {
  const examples = [...OPERATOR_TERMS_DRAFT.matchAll(/^- (\w+): making cost Rs (\d+), expected profit (\d+)%\. The Operator's profit is Rs (\d+)\. The final amount credited to the Operator is Rs (\d+)\.$/gm)];
  assert.deepEqual(examples.map(found => [found[1], Number(found[2]), Number(found[3])]), DISHES);
  for (const [, , cost, percent, profit, credited] of examples) assert.deepEqual(operatorPay(cost, percent), { making: Number(cost), profit: Number(profit), credited: Number(credited) });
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
test("a bank account already given may be left empty", () => {
  assert.equal(checkStep("bank", EMPTY_SIGNING, {}).field, "accountHolder");
  assert.equal(checkStep("bank", EMPTY_SIGNING, { bankEnding: "3456" }), null);
  assert.equal(checkStep("bank", { ...EMPTY_SIGNING, accountNumber: "123456" }, { bankEnding: "3456" }).field, "accountHolder");
  assert.deepEqual(Object.keys(draftOf({ ...EMPTY_SIGNING, legalName: "A", accountNumber: "123456" })), ["legalName"]);
});
test("passwords", () => { assert.equal(passwordProblem("short", "short")[0], "password"); assert.equal(passwordProblem("long enough words", "other")[0], "again"); assert.equal(passwordProblem("long enough words", "long enough words"), null); });
test("where an operator stands and whose turn it is", () => {
  const now = Date.parse("2026-12-29T00:00:00Z"), row = { status: "INVITED", online: true, contactName: "Ravi S", emailStatus: "EMAIL_ACCEPTED", inviteExpiresAt: "2027-01-05T00:00:00Z", activationExpiresAt: "2027-01-05T00:00:00Z" };
  const at = more => { const state = operatorState({ ...row, ...more }, now); return [state.stage, state.ours]; };
  assert.deepEqual([at({}), at({ openedAt: "2026-12-28T00:00:00Z" }), at({ status: "SUBMITTED" }), at({ status: "APPROVED" }), at({ status: "ACTIVE" })], [["invited", false], ["opened", false], ["signed", true], ["approved", false], ["live", false]]);
  assert.deepEqual([at({ inviteExpiresAt: "2026-12-01T00:00:00Z" }), at({ emailStatus: "EMAIL_REJECTED" }), at({ online: false }), at({ status: "CHANGES_REQUIRED", reviewNote: "x" })], [["expired", true], ["invited", true], ["expired", true], ["fix", false]]);
});
test("an invitation needs a food court, and a person, and no percentage", () => {
  const form = { ...EMPTY_INVITE, locationId: "1", businessName: "A", contactName: "B", email: "a@b.in", phone: "+91 98765 43210" };
  assert.equal(inviteProblem(form), null); assert.equal(inviteProblem(EMPTY_INVITE).field, "locationId"); assert.equal(inviteProblem({ ...form, phone: "123" }).field, "phone");
  for (const key of ["platformCommission", "spaceCommission"]) assert.equal(key in form, false, "No percentage is agreed with an operator");
  assert.match(whatsAppLink("9876543210", "hi"), /wa\.me\/919876543210/);
});
