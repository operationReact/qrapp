import test from "node:test";
import assert from "node:assert/strict";
import { blocksOf, bodyOf, clausesOf, titleProblem } from "./agreement.js";
import { OPERATOR_TERMS_DRAFT } from "../content/operatorTermsDraft.js";
import { PARTNER_TERMS_DRAFT } from "../content/partnerTermsDraft.js";

test("opening an agreement in parts and saving it changes nothing", () => {
  for (const draft of [OPERATOR_TERMS_DRAFT, PARTNER_TERMS_DRAFT]) assert.equal(bodyOf(clausesOf(draft)), draft.trim());
  assert.equal(bodyOf(clausesOf("Hello.\n\n1. One\nA.\n\nB.")), "Hello.\n\n1. One\nA.\n\nB.");
});
test("parts stay numbered in order when one is removed", () => {
  const { intro, clauses } = clausesOf("1. One\nA.\n\n2. Two\nB.\n\n3. Three\nC.");
  assert.equal(bodyOf({ intro, clauses: clauses.filter((_, n) => n !== 1) }), "1. One\nA.\n\n2. Three\nC.");
  assert.equal(titleProblem("Three"), ""); assert.match(titleProblem("Three."), /full stop/); assert.match(titleProblem(" "), /name/);
});
test("every word of the agreement is shown", () => {
  const words = text => text.replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ");
  for (const { text } of clausesOf(OPERATOR_TERMS_DRAFT).clauses) {
    const shown = blocksOf(text).map(b => b.type === "points" ? b.items.join(" ") : b.type === "examples" ? b.rows.map(r => `${r.name}: making cost ${r.making}, expected profit ${r.percent}. The ${r.whose} profit is ${r.profit}. The final amount credited to ${r.to} is ${r.credited}.`).join(" ") : b.text).join(" ");
    assert.deepEqual(words(shown), words(text));
  }
  const part = title => clausesOf(OPERATOR_TERMS_DRAFT).clauses.find(clause => clause.title === title).text;
  assert.equal(blocksOf(part("Approved Payout")).filter(b => b.type === "sum").length, 1);
  assert.equal(blocksOf(part("Illustrative Examples")).find(b => b.type === "examples").rows.length, 3);
  // Agreements already signed say it the old way.
  assert.equal(blocksOf("- Tea: making cost Rs 20, expected profit 100%. Your profit is Rs 20. The final amount credited to you is Rs 40.")[0].rows[0].to, "you");
});
