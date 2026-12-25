import test from "node:test";
import assert from "node:assert/strict";
import { advanceOf, balanceOf, eventName, groupParties, leafOf, matchesParty, partyMoney, PARTY_GROUPS, PARTY_STATUS, statusOf, totalOf } from "./partyOrders.js";

test("every status belongs to one list and has its own words", () => {
  assert.equal(Object.keys(PARTY_STATUS).length, 11);
  for (const status of Object.values(PARTY_STATUS)) assert.ok(PARTY_GROUPS.some((group) => group.key === status.group) && status.next);
  assert.equal(new Set(Object.values(PARTY_STATUS).map((status) => status.admin)).size, 11);
  assert.equal(statusOf({ status: "SOMETHING_NEW" }).group, "CLOSED");
});
test("open work is sorted by party date, closed bookings by newest", () => {
  const groups = groupParties([{ id: 1, status: "NEW", eventDateTime: "2027-02-01T10:00:00" }, { id: 2, status: "UNDER_REVIEW", eventDateTime: "2027-01-01T10:00:00" }, { id: 3, status: "NEW" }, { id: 4, status: "CANCELLED" }, { id: 5, status: "COMPLETED" }, null]);
  assert.deepEqual(groups[0].orders.map((order) => order.id), [2, 1, 3]);
  assert.deepEqual(groups[4].orders.map((order) => order.id), [5, 4]);
  assert.deepEqual(groupParties(undefined).map((group) => group.orders.length), [0, 0, 0, 0, 0]);
});
test("money counts only confirmed and delivered parties", () => {
  assert.deepEqual(partyMoney([{ status: "CONFIRMED", estimatedTotalAmount: 1000, advancePaidAmount: 300 }, { status: "DELIVERED", estimatedAmount: 500, balanceAmount: 350 }, { status: "ESTIMATE_SENT", estimatedTotalAmount: 9000 }]), { count: 2, worth: 1500, due: 1050 });
  assert.equal(totalOf({ estimatedTotalAmount: null, estimatedAmount: 50 }), 50);
  assert.equal(advanceOf({ estimatedAmount: 50 }), 15);
  assert.equal(advanceOf({}), null);
  assert.equal(balanceOf({}), null);
});
test("search finds number, name, phone, place and dish", () => {
  const order = { id: 42, userName: "Asha", userPhone: "9000000000", venue: "Block B", eventType: "Birthday", menuItems: ["Veg Biryani"] };
  for (const words of ["", "#42", "asha", "9000", "block b", "birth", "biryani"]) assert.ok(matchesParty(order, words), words);
  assert.equal(matchesParty(order, "wedding"), false);
});
test("the calendar leaf counts days, not hours", () => {
  const now = new Date(2026, 11, 25, 23, 50);
  assert.equal(leafOf({ eventDateTime: "2026-12-26T00:10:00" }, now).away, "Tomorrow");
  assert.equal(leafOf({ eventDateTime: "2026-12-25T08:00:00" }, now).away, "Today");
  assert.equal(leafOf({ eventDateTime: "2026-12-11T14:56:00" }, now).away, "Date passed");
  assert.equal(leafOf({ eventDateTime: "2027-01-27T06:41:00" }, now).away, "In 33 days");
  assert.equal(leafOf({}, now), null);
  assert.equal(eventName({ eventType: "Birthday Event" }), "Birthday");
  assert.equal(eventName({}), "Party");
});
