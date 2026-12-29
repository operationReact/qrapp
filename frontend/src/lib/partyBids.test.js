import test from "node:test";
import assert from "node:assert/strict";
import { agreedCost, BID_STATUS, bidsOf, bidSummary, givenBid, MY_GROUPS, myParty, pricedBids, priceNumber, reached, replyTimes } from "./partyBids.js";
import { rupees } from "./partyOrders.js";

const bid = (status, more = {}) => ({ partyOrderId: 5, operatorName: "Op", status, price: null, agreedPrice: null, ...more });
test("a card says where the party stands with operators", () => {
  assert.equal(bidSummary([], rupees), null);
  assert.deepEqual(bidSummary([bid("ASKED"), bid("PRICED", { price: 9000 }), bid("PRICED", { price: 8000 })], rupees), { tone: "PRICED", title: "Lowest ₹8,000", text: "2 of 3 sent a price" });
  assert.equal(bidSummary([bid("ASKED")], rupees).title, "Waiting for prices"); assert.equal(bidSummary([bid("DECLINED")], rupees).text, "1 said no");
  assert.match(bidSummary([bid("ACCEPTED", { agreedPrice: 8000 }), bid("CLOSED", { price: 9000 })], rupees).text, /Doing it for ₹8,000/);
  assert.equal(bidSummary([bid("DELIVERED", { agreedPrice: 8000, paidAt: "x", paidAmount: 8000 })], rupees).text, "Paid ₹8,000");
});
test("an operator's price is a cost only once they accepted it", () => {
  assert.equal(agreedCost([bid("PRICED", { price: 8000 })]), null); assert.equal(agreedCost([bid("CHOSEN", { agreedPrice: 8000 })]), null); assert.equal(agreedCost([bid("ACCEPTED", { agreedPrice: "8000.00" })]), 8000);
  assert.equal(givenBid([bid("CLOSED"), bid("CHOSEN")]).status, "CHOSEN");
  assert.deepEqual(pricedBids([bid("PRICED", { price: 9 }), bid("CLOSED", { price: 7 }), bid("DECLINED", { price: 5 })]).map((b) => b.price), [7, 9]);
  assert.equal(bidsOf([bid("ASKED"), { partyOrderId: 6 }], { id: "5" }).length, 1); assert.deepEqual(bidsOf(undefined, { id: 5 }), []);
});
test("an operator finds each party in one list", () => {
  const now = Date.parse("2027-01-02T00:00:00Z"), group = (status, more) => myParty(bid(status, more), now).group;
  for (const status of Object.keys(BID_STATUS)) assert.ok(MY_GROUPS.some(([key]) => key === group(status)), status);
  assert.equal(group("ASKED", { replyBy: "2027-01-01T00:00:00Z" }), "CLOSED"); assert.equal(group("CHOSEN", { replyBy: "2027-01-01T00:00:00Z" }), "ANSWER");
  assert.equal(group("ACCEPTED", { cancelled: true }), "CLOSED"); assert.equal(myParty(bid("DELIVERED", { paidAt: "x" }), now).label, "Paid");
});
test("answer times are still to come and before the party", () => {
  const now = new Date(2027, 0, 2, 21, 0);
  assert.deepEqual(replyTimes("2027-01-20T19:00:00", now).map((time) => time.label), ["Tomorrow, 8 pm", "In 3 days"]);
  assert.deepEqual(replyTimes("2027-01-04T10:00:00", now).map((time) => time.label), ["Tomorrow, 8 pm"]);
  assert.deepEqual(["", "0", "abc", "8000", "8000.5"].map(priceNumber), [null, null, null, 8000, 8000.5]);
});
test("the team knows when an operator has to be called", () => {
  assert.equal(reached({}), null);
  assert.deepEqual(reached({ emailStatus: "SENT", alertedDevices: 2 }), { call: false, text: "Emailed and alerted on 2 devices" });
  assert.equal(reached({ emailStatus: "SENT", alertedDevices: 0 }).text, "Emailed");
  assert.equal(reached({ emailStatus: "FAILED", alertedDevices: 1 }).call, false);
  assert.deepEqual(reached({ emailStatus: "NO_ADDRESS", alertedDevices: 0 }), { call: true, text: "No email address. Please call them" });
});
