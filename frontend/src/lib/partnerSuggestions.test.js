import test from "node:test";
import assert from "node:assert/strict";
import { answerProblem, changeOf, countOf, keep, newKey, partsOf, toSend } from "./partnerSuggestions.js";

test("the agreement is cut where the server cuts it", () => {
  assert.deepEqual(partsOf("1. Notice\r\n30 days.\nBy email.\r\n\r\n\n2. Net\nYou.\n\nThank you.").map(p => [p.index, p.heading, p.text]), [[0, "1. Notice", "30 days.\nBy email."], [1, "2. Net", "You."], [2, null, "Thank you."]]);
  assert.equal(partsOf(`${"x".repeat(80)}\nmore`)[0].heading, null);
});
test("a change shows only the words that differ", () => {
  const { lead, removed, added, tail } = changeOf("Either of us can end this agreement with 30 days' written notice, by email.", "Either of us can end this agreement with 60 days' written notice, by email.");
  assert.deepEqual([lead, removed, added, tail], ["Either of us can end this agreement with ", "30", "60", "days' written notice, by email."]);
  assert.deepEqual(changeOf("a b", "a b c"), { lead: "a b ", removed: "", added: "c", tail: "" });
  assert.match(changeOf("one two three four five six seven eight nine ten old", "one two three four five six seven eight nine ten new").lead, /^…two/);
});
test("each part has one suggestion and new points stay apart", () => {
  let items = keep([], { key: "4", part: 4, want: "a" }); items = keep(items, { key: newKey(items), part: null, want: "n" }); items = keep(items, { key: "4", part: 4, want: "b" }); items = keep(items, { key: "1", part: 1, want: "c", why: "w" }); items = keep(items, { key: newKey(items), part: null, want: "m" });
  assert.deepEqual(items.map(i => [i.key, i.want]), [["1", "c"], ["4", "b"], ["new-1", "n"], ["new-2", "m"]]);
  assert.deepEqual(toSend(items)[0], { part: 1, want: "c", why: "w" }); assert.equal(toSend(items)[1].why, null);
  assert.deepEqual([countOf(1), countOf(2)], ["1 suggestion", "2 suggestions"]);
});
test("an answer is ready only when the partner will understand it", () => {
  const item = { part: 0, oldText: "30 days." }, point = { part: null, oldText: null };
  assert.ok(answerProblem(item, undefined)); assert.ok(answerProblem(item, { agree: false, reply: " " })); assert.equal(answerProblem(item, { agree: false, reply: "Because" }), null);
  assert.match(answerProblem(item, { agree: true, text: "30 days. " }), /Change the wording/); assert.equal(answerProblem(item, { agree: true, text: "60 days." }), null);
  assert.match(answerProblem(point, { agree: true, heading: "", text: "x" }), /title/); assert.equal(answerProblem(point, { agree: true, heading: "Sundays", text: "x" }), null);
});
