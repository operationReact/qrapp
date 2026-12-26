// What the customer's orders page says and in what order. No drawing here; see components/orders/my.
import { hasFood, orderCall } from "./liveOrder.js";

const SAME = { PLACED: "ORDER_PLACED", ACKNOWLEDGED: "ORDER_PLACED" };
const paid = (order) => String(order?.paymentStatus ?? "PENDING").trim().toUpperCase();
/** Where an order is. An online payment that never finished is its own case: the kitchen does not see that order. */
export const statusOf = (order) => {
  const raw = String(order?.status ?? "").trim().toUpperCase(), status = SAME[raw] || raw;
  return ["ORDER_PLACED", "PRE_ORDERED"].includes(status) && ["RAZORPAY", "PHONEPE"].includes(order?.paymentMethod) && ["PENDING", "FAILED"].includes(paid(order)) ? "UNPAID" : status;
};
/** Active orders, the ones to act on first at the front. */
export const ACTIVE = ["READY", "PREPARING", "ORDER_PLACED", "PRE_ORDERED", "UNPAID"];
export const isActive = (order) => ACTIVE.includes(statusOf(order));

export const FILTERS = [["ALL", "All"], ["ACTIVE", "Active"], ["COMPLETED", "Collected"], ["CANCELLED", "Cancelled"]];
export const STAGES = [["ALL", "All"], ["READY", "Ready"], ["PREPARING", "Cooking"], ["ORDER_PLACED", "Placed"], ["PRE_ORDERED", "To confirm"], ["UNPAID", "Not paid"]];

const time = (order) => Date.parse(order?.createdAt) || 0;
export const newestFirst = (orders) => [...orders].sort((a, b) => time(b) - time(a) || b.id - a.id);
export const activeFirst = (orders) => newestFirst(orders).sort((a, b) => ACTIVE.indexOf(statusOf(a)) - ACTIVE.indexOf(statusOf(b)));
export const inFilter = (order, filter) => filter === "ALL" || (filter === "ACTIVE" ? isActive(order) : statusOf(order) === filter);

export function statusLabel(order) {
  const status = statusOf(order);
  return { READY: "Ready", PREPARING: hasFood(order) ? "Cooking" : "Being made", ORDER_PLACED: order?.preOrder ? "Confirmed" : "Placed", PRE_ORDERED: "Waiting to confirm", UNPAID: "Payment not finished", COMPLETED: "Collected", CANCELLED: "Cancelled" }[status] || "Order update";
}

export function progressOf(order) {
  const steps = [...(order?.preOrder ? [["PRE_ORDERED", "Sent"]] : []), ["ORDER_PLACED", order?.preOrder ? "Confirmed" : "Placed"], ["PREPARING", hasFood(order) ? "Cooking" : "Making"], ["READY", "Ready"]];
  return { steps: steps.map(([key, label]) => ({ key, label })), now: steps.findIndex(([key]) => key === statusOf(order)) };
}

export const firstName = (order) => order?.items?.[0]?.name || "Your order";
export const itemsText = (order) => { const count = (order?.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0); return count > 1 ? `${count} items` : ""; };
export const nameOf = (order) => { const items = order?.items || []; return items.length ? `${items[0].name || "Item"}${items.length > 1 ? ` + ${items.length - 1} more` : ""}` : "Your order"; };
export const rupees = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN", { minimumFractionDigits: Number(amount || 0) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Money to hand over at the counter for this order. */
export const isDue = (order) => isActive(order) && paid(order) === "PENDING" && order.paymentMethod === "PAY_AT_STALL";
const BY = { WALLET: "from wallet", PHONEPE: "with PhonePe", RAZORPAY: "online", PAY_AT_STALL: "at the stall" };
export function paymentLine(order) {
  const state = paid(order), by = BY[order?.paymentMethod];
  if (state === "PAID") return by ? `Paid ${by}` : "Paid";
  if (state === "REFUNDED") return "Refunded";
  if (state === "FAILED") return "Payment failed";
  if (state.includes("PROCESSING")) return "Payment is being checked";
  if (!isActive(order)) return "Not paid";
  return isDue(order) ? "Pay at the stall" : statusOf(order) === "UNPAID" ? "Not paid" : "Payment pending";
}

/** The refund of a cancelled order in one line, then step by step. Null when there is nothing to say. */
export function refundOf(order) {
  const status = order?.refundStatus;
  if (statusOf(order) !== "CANCELLED" || !status) return null;
  if (status === "NOT_REQUIRED") return { tone: "none", line: "Not paid, so no refund is due", steps: [] };
  const money = rupees(order.refundAmount ?? order.total), bank = ["RAZORPAY", "PHONEPE"].includes(order.paymentMethod), wallet = order.paymentMethod === "WALLET", done = status === "REFUNDED", stall = status === "MANUAL_REQUIRED";
  const line = done ? (wallet ? `${money} is back in your wallet` : bank ? `${money} was sent to your bank` : `${money} was refunded`) : stall ? `Collect ${money} from the stall team` : bank ? `${money} is on its way to your bank` : `${money} refund has started`;
  return {
    tone: done ? "done" : "going", line,
    note: done && bank ? "Your bank can take 5 to 7 working days to show it." : "",
    steps: [
      { label: "Order cancelled", at: order.cancelledAt || order.createdAt, done: true },
      { label: stall ? "The stall team was told" : "Refund started", at: order.refundRequestedAt, done: ["PENDING", "MANUAL_REQUIRED", "REFUNDED"].includes(status) },
      { label: wallet ? "Money in your wallet" : bank ? "Sent to your bank" : "Money given back", at: order.refundCompletedAt, done, text: done ? "" : stall ? "Ask at the counter" : bank ? "Can take up to 7 working days" : "This page will update" },
    ],
  };
}

const word = (value) => (value ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase() : "");
function paidWith(refund) {
  const method = refund?.paymentMethod?.toLowerCase();
  if (!method) return "";
  if (method === "upi") return refund.paymentVpa ? `${refund.paymentVpa}, UPI` : "UPI";
  if (method === "card") return refund.paymentCardLast4 ? `Card ending ${refund.paymentCardLast4}` : "Card";
  if (method === "netbanking") return refund.paymentBank ? `${refund.paymentBank}, net banking` : "Net banking";
  return word(method);
}
/** Everything to quote to a bank or to support. */
export function refundDetails(order) {
  const refund = order?.refunds?.[0], bank = ["RAZORPAY", "PHONEPE"].includes(order?.paymentMethod);
  return [
    ["Refund to", { RAZORPAY: "Original payment method", PHONEPE: "Original payment method", WALLET: "Wallet", PAY_AT_STALL: "Handled by the stall team" }[order?.paymentMethod]],
    ["Refund ID", refund?.providerRefundId || order?.refundReference], ["Payment ID", refund?.paymentId],
    ["Original payment", refund?.paymentAmount != null ? rupees(refund.paymentAmount) : ""], ["Paid with", paidWith(refund)],
    ["Speed", word(refund?.speedProcessed || refund?.speedRequested)], ["Bank reference (RRN)", bank && order?.refundStatus !== "NOT_REQUIRED" ? refund?.acquirerArn || "Waiting for the bank" : ""], ["Reason", order?.cancelReason],
  ].filter(([, value]) => value);
}

const dayKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
export function dayOf(value, now = new Date(), short = false) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "Date unavailable";
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(now)) return "Today";
  if (dayKey(date) === dayKey(yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-IN", { ...(short ? {} : { weekday: "long" }), day: "numeric", month: "short", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}
/** The same, without the weekday, for tight places. */
export const shortDay = (value, now) => dayOf(value, now, true);
export function byDay(orders, now) {
  const days = [];
  for (const order of orders) { const day = dayOf(order.createdAt, now); if (days.at(-1)?.day === day) days.at(-1).orders.push(order); else days.push({ day, orders: [order] }); }
  return days;
}

/** Can be put in the cart again. A pre-order is planned for a day, so it starts from its own page. */
export const canReorder = (order) => !order?.preOrder && Boolean(order?.items?.some((item) => item.itemId != null && item.quantity > 0));

/** Dishes collected before that this food court can serve now, most recent first, at today's price. */
export function dishesAgain(orders, menu, orderable, most = 8) {
  const now = new Map((Array.isArray(menu) ? menu : []).filter(orderable).map((item) => [String(item.id), item])), seen = new Map();
  for (const order of newestFirst(orders)) {
    if (statusOf(order) !== "COMPLETED") continue;
    for (const item of order.items || []) { const dish = now.get(String(item.itemId)); if (dish && !seen.has(dish.id)) seen.set(dish.id, { dish, at: order.createdAt }); }
    if (seen.size >= most) break;
  }
  return [...seen.values()].slice(0, most);
}

/** What the customer comes back for, once they have had it at least twice. */
export function favouriteOf(orders) {
  const times = new Map();
  for (const order of orders) for (const name of new Set((order.items || []).map((item) => item.name).filter(Boolean))) times.set(name, (times.get(name) || 0) + 1);
  const [name, count] = [...times].sort((a, b) => b[1] - a[1])[0] || [];
  return count > 1 ? { name, count } : null;
}

/** Refunds that have not reached the customer yet. */
export const refundsWaiting = (orders) => orders.filter((order) => statusOf(order) === "CANCELLED" && ["PENDING", "MANUAL_REQUIRED"].includes(order.refundStatus)).reduce((sum, order) => sum + Number(order.refundAmount ?? order.total ?? 0), 0);

/** One plain sentence for where an open order is. */
export function nowLine(order) {
  const status = statusOf(order);
  return { READY: "Ready, come and collect", PREPARING: hasFood(order) ? "Cooking right now" : "Being made right now", ORDER_PLACED: order?.preOrder ? "Confirmed for your pickup time" : "The kitchen will start soon", UNPAID: "Payment not finished", PRE_ORDERED: "Waiting for the food court to confirm" }[status] || statusLabel(order);
}

export { orderCall };

/** For an order whose online payment never finished. */
export const UNPAID_NOTE = "This order hasn’t reached the kitchen. If you did pay, it updates by itself in a few minutes. If not, it closes and nothing is charged.";
