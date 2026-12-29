import test from "node:test";
import assert from "node:assert/strict";
import { advanceOf, atLocation, balanceOf, dayOf, groupParties, isClaimed, matchesParty, needsTeam, partyMoney, PARTY_GROUPS, partyProfit, PARTY_STATUS, priceError, priceRequest, priceTotals, statusOf, totalOf } from "./partyOrders.js";

test("every status belongs to one list and has its own words", () => {
  assert.equal(Object.keys(PARTY_STATUS).length, 11);
  for (const status of Object.values(PARTY_STATUS)) assert.ok(PARTY_GROUPS.some((group) => group.key === status.group) && status.mine);
  assert.equal(new Set(Object.values(PARTY_STATUS).map((status) => status.admin)).size, 11);
  assert.equal(statusOf({ status: "SOMETHING_NEW" }).group, "CLOSED");
});
test("open work is sorted by party date, closed bookings by newest", () => {
  const groups = groupParties([{ id: 1, status: "NEW", eventDateTime: "2027-02-01T10:00:00" }, { id: 2, status: "UNDER_REVIEW", eventDateTime: "2027-01-01T10:00:00" }, { id: 3, status: "NEW" }, { id: 4, status: "CANCELLED" }, { id: 5, status: "COMPLETED" }, null]);
  assert.deepEqual(groups[0].orders.map((order) => order.id), [2, 1, 3]);
  assert.deepEqual(groups[5].orders.map((order) => order.id), [5, 4]);
  assert.deepEqual(groupParties(undefined).map((group) => group.orders.length), [0, 0, 0, 0, 0, 0]);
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
  assert.equal(dayOf({ eventDateTime: "2026-12-26T00:10:00" }, now).away, "Tomorrow");
  assert.equal(dayOf({ eventDateTime: "2026-12-25T08:00:00" }, now).away, "Today");
  assert.equal(dayOf({ eventDateTime: "2026-12-11T14:56:00" }, now).away, "Date passed");
  assert.equal(dayOf({ eventDateTime: "2027-01-27T06:41:00" }, now).away, "In 33 days");
  assert.equal(dayOf({}, now), null);
  assert.equal(dayOf({ eventDateTime: "2027-01-27T19:00:00" }, now).time.toLowerCase(), "7 pm");
});
test("a claimed payment waits for the team, and an old price goes back to them", () => {
  const claimed = { status: "ADVANCE_PENDING", advanceClaimedAt: "2026-12-26T10:00:00Z" };
  assert.equal(isClaimed(claimed), true); assert.equal(statusOf(claimed).group, "PAID"); assert.equal(statusOf({ status: "ADVANCE_PENDING" }).group, "WAITING");
  assert.equal(isClaimed({ status: "CONFIRMED", advanceClaimedAt: "2026-12-26T10:00:00Z" }), false);
  assert.equal(statusOf({ status: "DELIVERED", balanceClaimedAt: "2026-12-26T10:00:00Z" }).group, "PAID");
  const old = { status: "ESTIMATE_SENT", estimateExpiresAt: "2026-12-01T00:00:00Z" }; assert.equal(statusOf(old, Date.parse("2026-12-02")).key, "ESTIMATE_EXPIRED"); assert.equal(statusOf(old, Date.parse("2026-11-30")).group, "WAITING");
  assert.deepEqual([claimed, { status: "NEW" }, { status: "CONFIRMED", callbackRequested: true }, { status: "CANCELLED", callbackRequested: true }, { status: "CONFIRMED" }].map(needsTeam), [true, true, true, false, false]);
});
test("bookings without a food court are never hidden", () => {
  const list = [{ id: 1, locationId: 1 }, { id: 2, locationId: 2 }, { id: 3, locationId: null }];
  assert.deepEqual(atLocation(list, "1").map((order) => order.id), [1, 3]); assert.equal(atLocation(list, null).length, 3); assert.deepEqual(atLocation(undefined, 1), []);
});
test("a price names the dish that is missing something and leaves nothing out", () => {
  const form = { each: true, amount: "", cost: "", rows: [{ name: "Biryani", price: "180", cost: "120" }, { name: "Raita", price: "20", cost: "" }, { name: " ", price: "", cost: "" }], note: " Plates too ", team: "", hours: 48 };
  assert.match(priceError(form), /Raita costs/); assert.deepEqual(priceTotals(form, 50), { total: 10000, cost: null });
  form.rows[1].cost = "0"; assert.equal(priceError(form), ""); assert.deepEqual(priceTotals(form, 50), { total: 10000, cost: 6000 });
  assert.deepEqual(priceRequest(form), { menuItems: [{ itemName: "Biryani", quotedPrice: 180, estimatedCost: 120 }, { itemName: "Raita", quotedPrice: 20, estimatedCost: 0 }], estimateNote: "Plates too", adminNotes: undefined, currency: "INR", estimateExpiryHours: 48 });
  assert.match(priceError({ ...form, rows: [] }), /at least one/);
  const one = { ...form, each: false }; assert.match(priceError(one), /costs to make/); assert.match(priceError({ ...one, cost: "6000" }), /selling price/);
  assert.deepEqual([priceRequest({ ...one, amount: "9000", cost: "6000" })].map((r) => [r.estimatedAmount, r.estimatedExpense]), [[9000, 6000]]);
});
test("an operator's agreed price is the cost, whatever else is typed", () => {
  const form = { each: true, amount: "", cost: "", rows: [{ name: "Biryani", price: "180", cost: "" }], note: "", team: "", hours: 48 };
  assert.equal(priceError(form, 8000), ""); assert.deepEqual(priceTotals(form, 50, 8000), { total: 9000, cost: 8000 });
  const sent = priceRequest(form, 8000); assert.equal(sent.estimatedExpense, 8000); assert.deepEqual(sent.menuItems, [{ itemName: "Biryani", quotedPrice: 180 }]);
  assert.equal(priceRequest({ ...form, each: false, amount: "9000", cost: "1" }, 8000).estimatedExpense, 8000);
});
test("profit is what is left after the cost and the GST inside the price", () => {
  assert.deepEqual(partyProfit(10500, 6000), { price: 10500, gst: 500, cost: 6000, profit: 4000, percent: 67 });
  assert.ok(partyProfit(6000, 6000).profit < 0); assert.equal(partyProfit(100, 0).percent, null);
  for (const missing of [[null, 5], [0, 5], [100, null], ["x", 5]]) assert.equal(partyProfit(...missing), null);
});
