// What a party booking says, for the customer and for the admin. No React here; tested in partyOrders.test.js.

/** Every status: words for each side, how many of the four flags are up, and the admin's list it belongs to. */
export const PARTY_STATUS = {
  NEW: { admin: "New request", mine: "We’re checking your date", step: 1, group: "PRICE" },
  UNDER_REVIEW: { admin: "You’re working on it", mine: "We’re working out your price", step: 1, group: "PRICE" },
  PENDING_ESTIMATE: { admin: "Needs a price", mine: "We’re working out your price", step: 1, group: "PRICE" },
  ESTIMATE_SENT: { admin: "Waiting for a yes", mine: "Your price is ready", step: 2, group: "WAITING" },
  ESTIMATE_EXPIRED: { admin: "The price ran out", mine: "That price has run out", step: 1, group: "PRICE" },
  ADVANCE_PENDING: { admin: "Waiting for the advance", mine: "The advance books your date", step: 2, group: "WAITING" },
  CONFIRMED: { admin: "Booked", mine: "It’s booked. See you there!", step: 3, group: "UPCOMING" },
  DELIVERED: { admin: "Balance to collect", mine: "Hope it was a great party", step: 4, group: "BALANCE" },
  COMPLETED: { admin: "All done", mine: "Thank you for celebrating with us", step: 4, group: "CLOSED" },
  REJECTED: { admin: "Customer said no", mine: "You said no to the price", step: 0, group: "CLOSED" },
  CANCELLED: { admin: "Cancelled", mine: "This party was cancelled", step: 0, group: "CLOSED" },
};
export const FLAGS = ["Asked", "Priced", "Booked", "Party!"];
const PAID = { admin: "Says it’s paid", mine: "We’re checking your payment", group: "PAID" };
/** The customer said they paid and the team hasn't checked yet. */
export const isClaimed = (order) => Boolean((order?.status === "ADVANCE_PENDING" && order.advanceClaimedAt) || (order?.status === "DELIVERED" && order.balanceClaimedAt));
/** A price past its time counts as run out, even before the server has noticed. */
const statusNow = (order, now) => (order?.status === "ESTIMATE_SENT" && order.estimateExpiresAt && Date.parse(order.estimateExpiresAt) <= now ? "ESTIMATE_EXPIRED" : order?.status);
export function statusOf(order, now = Date.now()) {
  const key = statusNow(order, now), info = PARTY_STATUS[key] || { admin: "Unknown", mine: "", step: 0, group: "CLOSED" };
  return { key, ...info, ...(isClaimed(order) ? PAID : {}) };
}

/** The admin's lists, in the order the work happens. */
export const PARTY_GROUPS = [
  { key: "PRICE", label: "To price", empty: "No requests waiting for a price" },
  { key: "PAID", label: "Check payment", empty: "No payments to check" },
  { key: "WAITING", label: "With customer", empty: "Nobody has a price to answer" },
  { key: "UPCOMING", label: "Booked", empty: "No booked parties yet" },
  { key: "BALANCE", label: "To collect", empty: "No balance left to collect" },
  { key: "CLOSED", label: "Closed", empty: "No closed bookings" },
];
/** Bookings where the next move is the team's. */
export const needsTeam = (order) => { const { group } = statusOf(order); return group === "PRICE" || group === "PAID" || (group !== "CLOSED" && order.callbackRequested === true); };
/** The chosen food court's bookings, plus those with no food court, so that none is ever missed. */
export const atLocation = (orders, locationId) => (Array.isArray(orders) ? orders : []).filter((order) => locationId == null || order?.locationId == null || String(order.locationId) === String(locationId));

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


/** When the party is, in words. The server sends the time the customer picked, without a time zone. */
export function dayOf(order, now = new Date()) {
  const date = new Date(order?.eventDateTime);
  if (!order?.eventDateTime || Number.isNaN(date.getTime())) return null;
  const words = (options) => new Intl.DateTimeFormat("en-IN", options).format(date);
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(date) - midnight(now)) / 86400000);
  return {
    date: `${words({ weekday: "short" })} ${date.getDate()} ${words({ month: "long" })}`, short: `${date.getDate()} ${words({ month: "long" })}`, time: words({ hour: "numeric", ...(date.getMinutes() ? { minute: "2-digit" } : {}) }),
    days, away: days < 0 ? "Date passed" : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`,
  };
}

export const rupees = (value, digits = 2) => (money(value) == null ? "—" : `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: digits })}`);

/** Food GST. The customer's price already has it inside. */
export const PARTY_GST = 5;
const paise = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
/** What one price really leaves: { price, gst, cost, profit, percent of the cost }. Null until both numbers are there. */
export function partyProfit(price, cost) {
  const paid = money(price), spent = money(cost);
  if (!(paid > 0) || spent == null || spent < 0) return null;
  const gst = paise(paid - paid / (1 + PARTY_GST / 100)), profit = paise(paid - gst - spent);
  return { price: paid, gst, cost: spent, profit, percent: spent > 0 ? Math.round(profit / spent * 100) : null };
}

// Pricing a party: { each, amount, cost, rows: [{ name, price, cost }], note, team, hours }. Dish prices and costs are for one guest.
// `agreed` is what an operator is paid for the whole party. When there is one, it is the cost, and nobody types it again.
const amountOf = (text) => (String(text ?? "").trim() === "" ? null : money(text));
const named = (form) => form.rows.filter((row) => row.name.trim());
export function priceTotals(form, guests, agreed = null) {
  if (!form.each) return { total: amountOf(form.amount) ?? 0, cost: agreed ?? amountOf(form.cost) };
  const rows = named(form), total = paise(rows.reduce((sum, row) => sum + (amountOf(row.price) ?? 0), 0) * guests);
  const costed = rows.length > 0 && rows.every((row) => amountOf(row.cost) != null);
  return { total, cost: agreed ?? (costed ? paise(rows.reduce((sum, row) => sum + amountOf(row.cost), 0) * guests) : null) };
}
/** What is missing, naming the dish. A dish is never left out quietly. */
export function priceError(form, agreed = null) {
  if (!form.each) return agreed == null && amountOf(form.cost) == null ? "Enter what the whole party costs to make." : amountOf(form.amount) >= 1 ? "" : "Enter the selling price for the whole party.";
  const rows = named(form);
  if (!rows.length) return "Add at least one dish.";
  const uncosted = agreed == null && rows.find((row) => amountOf(row.cost) == null), unpriced = rows.find((row) => !(amountOf(row.price) > 0));
  return uncosted ? `Enter what ${uncosted.name.trim()} costs to make. Put 0 if it’s free.` : unpriced ? `Enter a selling price for ${unpriced.name.trim()}.` : "";
}
export const priceRequest = (form, agreed = null) => ({
  ...(form.each ? { menuItems: named(form).map((row) => ({ itemName: row.name.trim(), quotedPrice: Number(row.price), ...(agreed == null ? { estimatedCost: Number(row.cost) } : {}) })), ...(agreed == null ? {} : { estimatedExpense: agreed }) }
    : { estimatedAmount: Number(form.amount), estimatedExpense: agreed ?? Number(form.cost) }),
  estimateNote: form.note.trim() || undefined, adminNotes: form.team.trim() || undefined, currency: "INR", estimateExpiryHours: form.hours,
});
