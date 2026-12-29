// Operators' prices for a party, as the super admin and as the operator see them. No React here; tested in partyBids.test.js.

/** One word for each step, on both sides. `CLOSED` is a party that went to someone else or was taken back. */
export const BID_STATUS = {
  ASKED: { ours: "No price yet", theirs: "Send your price" }, PRICED: { ours: "Sent a price", theirs: "Price sent" }, CHOSEN: { ours: "Has to accept", theirs: "Yours if you accept" },
  ACCEPTED: { ours: "Accepted", theirs: "You’re doing this" }, DELIVERED: { ours: "Delivered", theirs: "Delivered" }, DECLINED: { ours: "Said no", theirs: "You said no" }, CLOSED: { ours: "Not chosen", theirs: "Not yours" },
};
const GIVEN = ["CHOSEN", "ACCEPTED", "DELIVERED"];
export const bidsOf = (bids, order) => (Array.isArray(bids) ? bids : []).filter((bid) => String(bid.partyOrderId) === String(order.id));
/** The operator who has the party now, if anyone does. */
export const givenBid = (bids) => bids.find((bid) => GIVEN.includes(bid.status)) || null;
/** What an operator is paid, once they said yes. Until then it isn't a cost we can count on. */
export const agreedCost = (bids) => { const bid = givenBid(bids); return bid && bid.status !== "CHOSEN" ? Number(bid.agreedPrice) : null; };
/** Prices that came in, lowest first. */
export const pricedBids = (bids) => bids.filter((bid) => bid.price != null && ["PRICED", "CLOSED"].includes(bid.status)).sort((a, b) => a.price - b.price);
export const bidName = (bid) => bid.operatorName || bid.locationName;

/** Where the party stands with operators, in one line for the booking card. */
export function bidSummary(bids, rupees) {
  const given = givenBid(bids);
  if (given) return { tone: given.status, title: bidName(given), text: given.paidAt ? `Paid ${rupees(given.paidAmount)}` : given.status === "CHOSEN" ? `Has to accept ${rupees(given.agreedPrice)}` : given.status === "DELIVERED" ? `Says it’s delivered. Pay ${rupees(given.agreedPrice)}` : `Doing it for ${rupees(given.agreedPrice)}` };
  const open = bids.filter((bid) => ["ASKED", "PRICED"].includes(bid.status)), prices = pricedBids(open), no = bids.filter((bid) => bid.status === "DECLINED").length;
  if (!open.length) return bids.length ? { tone: "DECLINED", title: "No operator yet", text: no ? `${no} said no` : "Taken back" } : null;
  return { tone: prices.length ? "PRICED" : "ASKED", title: prices.length ? `Lowest ${rupees(prices[0].price)}` : "Waiting for prices", text: `${prices.length} of ${open.length} sent a price` };
}

const late = (bid, now) => bid.status === "ASKED" && bid.replyBy && Date.parse(bid.replyBy) <= now;
/** The operator's own list a party belongs to, and its words. */
export function myParty(bid, now = Date.now()) {
  if (bid.cancelled && !bid.paidAt) return { group: "CLOSED", tone: "CLOSED", label: "Party cancelled" };
  if (late(bid, now)) return { group: "CLOSED", tone: "CLOSED", label: "Time to answer is over" };
  const group = { ASKED: "ANSWER", CHOSEN: "ANSWER", PRICED: "SENT", ACCEPTED: "MINE", DELIVERED: "DONE" }[bid.status] || "CLOSED";
  return { group, tone: bid.status, label: bid.paidAt ? "Paid" : BID_STATUS[bid.status].theirs };
}
export const MY_GROUPS = [["ANSWER", "To answer"], ["SENT", "Price sent"], ["MINE", "To deliver"], ["DONE", "Delivered"], ["CLOSED", "Closed"]];
export const priceNumber = (text) => { const value = Number(String(text).trim()); return String(text).trim() && value >= 1 && value <= 99999999 ? value : null; };

/** When operators have to answer by: tonight, or some days from now at 8 in the evening. */
export function replyTimes(eventDateTime, now = new Date()) {
  const at = (days) => { const date = new Date(now); date.setDate(date.getDate() + days); date.setHours(20, 0, 0, 0); return date; }, event = Date.parse(eventDateTime) || Infinity;
  return [["Today, 8 pm", at(0)], ["Tomorrow, 8 pm", at(1)], ["In 3 days", at(3)]].filter(([, date]) => date > now && date.getTime() < event).map(([label, date]) => ({ label, value: date.toISOString() }));
}

/** Was the operator reached about the last change? Null until we know. `call` is true when someone should ring them. */
export function reached(bid) {
  if (!bid.emailStatus) return null;
  const devices = Number(bid.alertedDevices) || 0, alerted = devices === 1 ? "alerted on 1 device" : `alerted on ${devices} devices`;
  if (bid.emailStatus === "SENT") return { call: false, text: devices ? `Emailed and ${alerted}` : "Emailed" };
  const why = bid.emailStatus === "FAILED" ? "The email didn’t go out" : "No email address";
  return devices ? { call: false, text: `${why}, but ${alerted}` } : { call: true, text: `${why}. Please call them` };
}
