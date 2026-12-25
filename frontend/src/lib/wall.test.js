import test from "node:test";
import assert from "node:assert/strict";
import { partyErrors, partyRequest, partyTotal, postTitle, postWords, timeAgo, weekendDays } from "./wall.js";

const form = { kind: "Birthday", guests: "40", menuId: 2, dishes: [], extras: [5], date: "2027-01-03", time: "19:00", venue: " Block 2 ", notes: "", budget: "", from: 10 };
const extras = [{ id: 5, name: "Birthday cake", price: "1200.00" }, { id: 6, name: "Decoration", price: 4500 }];
const now = new Date(2026, 11, 25, 21, 0);

test("a fixed menu is priced per guest, and extras once", () => {
  assert.deepEqual(partyTotal({ price: "249.00" }, [extras[0]], 40), { total: 11160, each: 279 });
  assert.equal(partyTotal(null, extras, 40), null); assert.equal(partyTotal({ price: 249 }, [], 0), null);
});
test("7 PM is sent as 7 PM, with the menu and never its price", () => {
  assert.deepEqual(partyRequest(form, extras), { eventDateTime: "2027-01-03T19:00:00", numberOfPeople: 40, eventType: "Birthday", menuItems: ["Party menu"], menuId: 2, extraIds: [5], venue: "Block 2", specialNotes: undefined, budgetAmount: undefined, inspiredByPostId: 10 });
});
test("own dishes carry the extras as wishes, and a budget", () => {
  const sent = partyRequest({ ...form, menuId: null, dishes: ["Biryani", "Birthday cake"], budget: "20000", from: null }, extras);
  assert.deepEqual([sent.menuItems, sent.menuId, sent.budgetAmount, sent.inspiredByPostId], [["Biryani", "Birthday cake"], undefined, 20000, undefined]);
});
test("a party needs guests, food and a time to come", () => {
  assert.deepEqual(partyErrors(form, now), {});
  assert.deepEqual(Object.keys(partyErrors({ ...form, guests: "9", menuId: null, date: "" }, now)), ["guests", "dishes", "when"]);
  assert.ok(partyErrors({ ...form, date: "2026-12-25", time: "19:00" }, now).when); assert.ok(partyErrors({ ...form, guests: "6000" }, now).guests);
});
test("weekend shortcuts leave two days to prepare", () => {
  assert.deepEqual(weekendDays(now).map(d => d.value), ["2026-12-27", "2027-01-02", "2027-01-03", "2027-01-09"]);
  assert.equal(weekendDays(new Date(2026, 11, 26))[0].value, "2027-01-02");
});
test("a post is named by its host, then by its occasion", () => {
  assert.equal(postTitle({ title: "Rohan turns 30", eventType: "Birthday" }), "Rohan turns 30");
  assert.equal(postTitle({ eventType: "Corporate", caption: "Launch done" }), "Office"); assert.equal(postWords({ eventType: "Corporate", caption: "Launch done" }), "Launch done");
  assert.equal(postTitle({}), "A Bro & Bro celebration"); assert.equal(postWords({ caption: "Launch done" }), "");
});
test("time is said the way people say it", () => {
  const at = Date.parse("2026-12-25T12:00:00Z"), ago = days => timeAgo(new Date(at - days * 86_400_000).toISOString(), at);
  assert.deepEqual([0, 1, 2, 8, 20].map(ago), ["Today", "Yesterday", "2 days ago", "Last week", "2 weeks ago"]); assert.equal(timeAgo(null, at), "");
});
