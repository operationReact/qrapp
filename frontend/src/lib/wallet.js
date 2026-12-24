export const QUICK_AMOUNTS = [100, 250, 500, 1000, 2000];
export const MAX_TOP_UP = 100000;
export const FILTERS = [["ALL", "All"], ["ADDED", "Added"], ["SPENT", "Spent"], ["REFUND", "Refunds"]];

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const whole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
/** ₹500 for whole rupees, ₹82.50 when there are paise. */
export const rupees = (value) => { const amount = Number(value) || 0; return Number.isInteger(amount) ? whole.format(amount) : money.format(amount); };

/** What's wrong with a top-up amount, or null. */
export function topUpProblem(value, minimum) {
  const amount = Number(value);
  if (!value || !Number.isInteger(amount) || amount < minimum) return `Enter ${rupees(minimum)} or more.`;
  return amount > MAX_TOP_UP ? `You can add up to ${rupees(MAX_TOP_UP)} at a time.` : null;
}

/** The amount to suggest: what the cart is short of, rounded up to a tidy figure, or the usual one. */
export function suggestedAmount(needed, minimum) {
  const amount = Math.max(Math.ceil(Number(needed) || 0), minimum);
  return Number(needed) > 0 ? Math.min(Math.ceil(amount / 10) * 10, MAX_TOP_UP) : Math.max(500, minimum);
}

const shortOrder = (tx) => { const last = String(tx.orderNumber || "").split("-").at(-1); return last && /^\d+$/.test(last) ? `#${Number(last)}` : tx.orderNumber || ""; };

/** One line of history in the customer's words. */
export function describe(tx) {
  const order = shortOrder(tx);
  if (tx.type === "DEBIT") return { kind: "spent", title: order ? `Order ${order}` : "Wallet payment", sign: "−" };
  if (tx.orderId) return { kind: "refund", title: order ? `Refund for order ${order}` : "Order refund", sign: "+" };
  if (tx.status === "PENDING") return { kind: "waiting", title: "Waiting for payment", sign: "" };
  if (tx.status === "FAILED") return { kind: "failed", title: /returned|support/i.test(tx.description || "") ? tx.description : "Payment not completed", sign: "" };
  return { kind: "added", title: "Money added", sign: "+" };
}

const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
const shortDay = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const longDay = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
export function when(value, now = new Date()) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  const key = day.format(date), today = day.format(now);
  const label = key === today ? "Today" : key === day.format(new Date(now.getTime() - 864e5)) ? "Yesterday"
    : key.slice(0, 4) === today.slice(0, 4) ? shortDay.format(date) : longDay.format(date);
  return `${label}, ${time.format(date)}`;
}

export function walletError(error, fallback) {
  const data = error?.response?.data;
  if (error?.response?.status >= 500 && error.response.status !== 503) return fallback;
  if (!error?.response && error?.request) return "You seem to be offline. Check your connection and try again.";
  return (typeof data === "string" ? data : data?.message) || (error?.response ? fallback : error?.message) || fallback;
}
