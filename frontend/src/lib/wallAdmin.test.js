import test from "node:test";
import assert from "node:assert/strict";
import { stepsUp, wallChanges, wallParties } from "./wallAdmin.js";

const photo = (id, extra = {}) => ({ id, status: "PUBLISHED", consentStatus: "GRANTED", displayOrder: 0, createdAt: "2026-12-20T10:00:00Z", ...extra });
const shared = (id, extra) => photo(id, { submissionId: 7, sourceType: "CUSTOMER", title: "Rohan turns 30", caption: "What a day", eventType: "Birthday", customerName: "Rohan", ...extra });
const ours = (id, extra) => photo(id, { sourceType: "ADMIN_CURATED", caption: "Friday feast", description: "Ninety plates", eventLabel: "Corporate", locationId: 1, ...extra });

test("photos shared together are one party", () => {
  const list = wallParties([shared(11), ours(21, { joinsPhotoId: 20 }), shared(10, { status: "PENDING_REVIEW" }), ours(20), ours(30, { eventLabel: "Client lunch", caption: "Good food", description: null })]);
  assert.deepEqual(list.map((party) => [party.key, party.photos.map((one) => one.id), party.state]), [["s7", [10, 11], "waiting"], ["p20", [20, 21], "up"], ["p30", [30], "up"]]);
  const [customer, team, old] = list;
  assert.deepEqual([customer.title, customer.words, customer.by, customer.postId], ["Rohan turns 30", "What a day", "Rohan", 10]); assert.deepEqual([team.title, team.words, team.kind], ["Friday feast", "Ninety plates", "Corporate"]);
  assert.deepEqual([old.title, old.words], ["Client lunch", "Good food"]); assert.deepEqual(wallParties(undefined), []);
});
test("state and order", () => {
  assert.deepEqual(["APPROVED", "UNPUBLISHED", "REJECTED"].map((status) => wallParties([ours(1, { status })])[0].state), ["down", "down", "declined"]);
  assert.deepEqual(wallParties([ours(1, { publishedAt: "2026-12-25T00:00:00Z" }), ours(2, { displayOrder: -1 })]).map((party) => party.photos[0].id), [2, 1]);
  assert.deepEqual(["PUBLISHED", "APPROVED", "UNPUBLISHED", "REJECTED"].map(stepsUp), [[], ["publish"], ["approve", "publish"], ["approve", "publish"]]);
});
test("only what changed is sent", () => {
  const [customer] = wallParties([shared(10), shared(11)]), [team] = wallParties([ours(20), ours(21, { joinsPhotoId: 20 })]), form = (party, extra) => ({ title: party.title, words: party.words, kind: party.kind, front: party.front, everywhere: party.everywhere, locationId: party.locationId, ...extra });
  assert.deepEqual(wallChanges(customer, form(customer)), []); assert.deepEqual(wallChanges(customer, form(customer, { title: "Rohan is 30 " })), [{ id: 10, change: { title: "Rohan is 30" } }]);
  assert.deepEqual(wallChanges(customer, form(customer, { front: true })), [{ id: 10, change: { displayOrder: -1 } }, { id: 11, change: { displayOrder: -1 } }]);
  assert.deepEqual(wallChanges(team, form(team, { everywhere: true })), [20, 21].map((id) => ({ id, change: { global: true } }))); assert.deepEqual(wallChanges(team, form(team, { words: "" }))[1].change, { caption: "Friday feast", description: "", eventLabel: "Corporate" });
});
