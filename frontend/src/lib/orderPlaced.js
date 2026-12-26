// What the page after checkout says, and when. It starts from what checkout knows and follows the kitchen from there.
import { hasFood, itemCount, wordsFor } from "./liveOrder.js";

const KNOWN = new Set(["PRE_ORDERED", "ORDER_PLACED", "PREPARING", "READY", "COMPLETED", "CANCELLED"]);
const SAME = { PLACED: "ORDER_PLACED", ACKNOWLEDGED: "ORDER_PLACED" };

/** Where the order is now. Before the server answers, an order that was just paid for is simply placed. */
export function statusOf(order, checkout = {}) {
  const status = String(order?.status ?? "").toUpperCase(), found = SAME[status] || status;
  return KNOWN.has(found) ? found : checkout.preOrder ? "PRE_ORDERED" : "ORDER_PLACED";
}

export const isPaid = (order, checkout = {}) => Boolean(order?.paid || String(order?.paymentStatus ?? "").toUpperCase() === "PAID" || (!order && checkout.paymentMethod && checkout.paymentMethod !== "PAY_AT_STALL"));

/** The live list only carries an unpaid order when it is to be paid at the stall, so that is what an unknown method means. */
const methodOf = (order, checkout) => order?.paymentMethod || checkout.paymentMethod || (order && !isPaid(order) ? "PAY_AT_STALL" : undefined);

/** Until the kitchen starts. An online payment still being confirmed cannot be cancelled from here: its refund could go missing. */
export const canCancel = (order, checkout = {}) => Boolean(order?.id) && ["PRE_ORDERED", "ORDER_PLACED"].includes(statusOf(order, checkout))
  && (isPaid(order, checkout) || ["PAY_AT_STALL", "WALLET"].includes(methodOf(order, checkout)));

export const rupees = (amount) => (amount == null || Number.isNaN(Number(amount)) ? "" : `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);

export function paymentLine(order, checkout = {}) {
  const method = methodOf(order, checkout), total = rupees(order?.total);
  if (statusOf(order, checkout) === "CANCELLED") return { title: total || "Payment", note: isPaid(order, checkout) ? "Refund started" : "Nothing was paid", due: false };
  if (method === "PAY_AT_STALL" && !isPaid(order, checkout)) return { title: total ? `Pay ${total} at the stall` : "Pay at the stall", note: "Cash or UPI at the counter", due: true };
  const by = { WALLET: "From your wallet", PHONEPE: "With PhonePe", RAZORPAY: "Online", PAY_AT_STALL: "At the stall" }[method] || "Online";
  return isPaid(order, checkout) || !order ? { title: total ? `${total} paid` : "Paid", note: by, due: false } : { title: total || "Payment", note: "Your payment is being confirmed", due: false };
}

/** The big words at the top. */
export function headline(order, checkout = {}, pickup = "") {
  const status = statusOf(order, checkout), food = !order || hasFood(order), pre = Boolean(checkout.preOrder || order?.preOrder);
  if (status === "PRE_ORDERED") return ["Pre-order sent!", `${pickup ? `Pickup: ${pickup}. ` : ""}The food court will confirm it first.`];
  if (status === "ORDER_PLACED") return pre ? ["You’re booked!", pickup ? `Pickup: ${pickup}` : "The food court has confirmed it."] : ["Order’s in!", "The kitchen has it and will start soon."];
  if (status === "PREPARING") return [food ? "It’s cooking!" : "Making it now!", `${wordsFor({ ...order, status }).stage}.`];
  if (status === "READY") return ["It’s ready!", "Show your number at the counter."];
  if (status === "COMPLETED") return [food ? "Enjoy it!" : "All yours!", "Thanks for ordering with us."];
  return ["Order cancelled", isPaid(order, checkout) ? (methodOf(order, checkout) === "WALLET" ? "The money is back in your wallet." : "Your money is on its way back to you.") : "You were not charged."];
}

/** The steps to show, and how many are behind us. */
export function stepsOf(order, checkout = {}) {
  const status = statusOf(order, checkout), food = !order || hasFood(order), pre = Boolean(checkout.preOrder || order?.preOrder);
  const steps = [...(pre ? [["PRE_ORDERED", "Sent"]] : []), ["ORDER_PLACED", pre ? "Confirmed" : "Placed", order?.createdAt], ["PREPARING", food ? "Cooking" : "Making", order?.startedAt], ["READY", "Ready", order?.readyAt]];
  return { steps: steps.map(([key, label, at]) => ({ key, label, at: pre && key === "ORDER_PLACED" ? null : at })), now: status === "COMPLETED" ? steps.length - 1 : steps.findIndex(([key]) => key === status) };
}

export const itemsLine = (order) => { const count = itemCount(order); return `${count} ${count === 1 ? "item" : "items"}`; };
