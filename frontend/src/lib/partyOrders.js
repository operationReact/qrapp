// What a party booking says, for the customer and for the admin. No React here; tested in partyOrders.test.js.

/** Every status: its colour name (see party-orders.css), words for each side, and what happens next. */
export const PARTY_STATUS = {
  NEW: { admin: "New request", mine: "Request sent", next: "We're checking your date. The price comes next.", step: 0, group: "PRICE" },
  UNDER_REVIEW: { admin: "Under review", mine: "Under review", next: "We're working out your menu and price.", step: 0, group: "PRICE" },
  PENDING_ESTIMATE: { admin: "Needs a price", mine: "Price on the way", next: "Your price is being prepared.", step: 0, group: "PRICE" },
  ESTIMATE_SENT: { admin: "Price sent", mine: "Price ready", next: "Check the price and accept it to hold your date.", step: 1, group: "WAITING" },
  ADVANCE_PENDING: { admin: "Advance pending", mine: "Advance pending", next: "Pay the advance to confirm your booking.", step: 1, group: "WAITING" },
  CONFIRMED: { admin: "Confirmed", mine: "Confirmed", next: "All set. Our team will call you before the day.", step: 2, group: "UPCOMING" },
  DELIVERED: { admin: "Balance due", mine: "Balance due", next: "Hope it was a great party. Only the balance is left.", step: 2, group: "BALANCE" },
  COMPLETED: { admin: "Completed", mine: "Completed", next: "Thank you for celebrating with us.", step: 3, group: "CLOSED" },
  ESTIMATE_EXPIRED: { admin: "Price expired", mine: "Price expired", next: "This price is no longer valid. Ask us for a new one.", step: null, group: "CLOSED" },
  REJECTED: { admin: "Declined by customer", mine: "Price declined", next: "You declined this price.", step: null, group: "CLOSED" },
  CANCELLED: { admin: "Cancelled", mine: "Cancelled", next: "This booking was cancelled.", step: null, group: "CLOSED" },
};
export const statusOf = (order) => PARTY_STATUS[order?.status] || { admin: "Unknown", mine: "Unknown", next: "", step: null, group: "CLOSED" };

/** The admin's lists, in the order the work happens. */
export const PARTY_GROUPS = [
  { key: "PRICE", label: "To price", empty: "No requests waiting for a price" },
  { key: "WAITING", label: "With customer", empty: "Nobody has a price to answer" },
  { key: "UPCOMING", label: "Confirmed", empty: "No confirmed parties yet" },
  { key: "BALANCE", label: "Balance due", empty: "No balance left to collect" },
  { key: "CLOSED", label: "Closed", empty: "No closed bookings" },
];

const when = (order) => Date.parse(order?.eventDateTime) || Infinity;
/** Open work by party date, soonest first. Closed bookings newest first. */
export function groupParties(orders) {
  const list = (Array.isArray(orders) ? orders : []).filter(Boolean);
  return PARTY_GROUPS.map((group) => ({
    ...group,
    orders: list.filter((order) => statusOf(order).group === group.key)
      .sort((a, b) => (group.key === "CLOSED" ? (Number(b.id) || 0) - (Number(a.id) || 0) : when(a) - when(b))),
  }));
}

const money = (value) => (value == null || !Number.isFinite(Number(value)) ? null : Number(value));
export const totalOf = (order) => money(order?.estimatedTotalAmount) ?? money(order?.estimatedAmount);
export const advanceOf = (order) => money(order?.advanceRequiredAmount) ?? (totalOf(order) == null ? null : totalOf(order) * 0.3);
export const balanceOf = (order) => money(order?.balanceAmount) ?? (totalOf(order) == null ? null : totalOf(order) - (money(order?.advancePaidAmount) ?? 0));

/** Confirmed and delivered parties: what they are worth and what is still to come in. */
export function partyMoney(orders) {
  const booked = (Array.isArray(orders) ? orders : []).filter((order) => ["CONFIRMED", "DELIVERED"].includes(order?.status));
  return { count: booked.length, worth: booked.reduce((sum, order) => sum + (totalOf(order) ?? 0), 0), due: booked.reduce((sum, order) => sum + (balanceOf(order) ?? 0), 0) };
}

export function matchesParty(order, words) {
  const q = String(words || "").trim().toLowerCase().replace(/^#/, "");
  return !q || [order.id, order.userName, order.userPhone, order.venue, order.eventType, ...(Array.isArray(order.menuItems) ? order.menuItems : [])].some((text) => String(text ?? "").toLowerCase().includes(q));
}

export const eventName = (order) => String(order?.eventType || "").trim().replace(/\s+event$/i, "") || "Party";

/** The date on the calendar leaf. The server sends the time the customer picked, without a time zone. */
export function leafOf(order, now = new Date()) {
  const date = new Date(order?.eventDateTime);
  if (!order?.eventDateTime || Number.isNaN(date.getTime())) return null;
  const words = (options) => new Intl.DateTimeFormat("en-IN", options).format(date);
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(date) - midnight(now)) / 86400000);
  return {
    month: words({ month: "short" }), day: String(date.getDate()), weekday: words({ weekday: "short" }), time: words({ hour: "numeric", minute: "2-digit" }),
    days, away: days < 0 ? "Date passed" : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`,
  };
}

export const rupees = (value, digits = 2) => (money(value) == null ? "—" : `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: digits })}`);
