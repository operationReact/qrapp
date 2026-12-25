// What the kitchen queue says about an order. No React here; tested in kitchenQueue.test.js.
import { isOrderPaid } from "./utils.js";

export const stageOf = (order) => {
  const status = String(order?.status ?? "").toUpperCase();
  return status.includes("PLACED") ? "NEW" : status === "PREPARING" ? "COOKING" : status === "READY" ? "READY" : null;
};

export const STAGES = {
  NEW: { label: "New", next: "PREPARING", action: "Start preparing", short: "Start" },
  COOKING: { label: "Cooking", next: "READY", action: "Mark ready", short: "Mark ready" },
  READY: { label: "Ready", next: "COMPLETED", action: "Hand over", short: "Hand over" },
};

/** "8m", "1h 20m", "2d 3h": minutes stay visible past the hour, because a kitchen counts them. */
export function waited(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m < 60) return `${m}m`;
  const [big, small, size] = m < 1440 ? ["h", "m", 60] : ["d", "h", 1440];
  const rest = size === 60 ? m % 60 : Math.floor((m % 1440) / 60);
  return `${Math.floor(m / size)}${big}${rest ? ` ${rest}${small}` : ""}`;
}

/** Late means late in the kitchen. Ready food waits for the customer, which is nobody's delay here. */
export const isLate = (order) => Boolean(order?.delayed) && stageOf(order) !== "READY";

export function timeWords(order) {
  const age = waited(order?.stageAgeMinutes);
  if (isLate(order)) return `${age} late`;
  return stageOf(order) === "READY" ? `Waiting ${age}` : age;
}

/** The active orders in the order a kitchen works: start, cook, hand over. Only stages that have orders. */
export function byStage(orders) {
  return Object.keys(STAGES).map((stage) => ({ stage, label: STAGES[stage].label, orders: orders.filter((order) => stageOf(order) === stage) })).filter((group) => group.orders.length);
}

/** What the customer pays: after coupons, not the sum of the menu prices. */
export function amountOf(order) {
  const due = Number(order?.customerPaid);
  const amount = Number.isFinite(due) && due > 0 ? due : Number(order?.total) || 0;
  return amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

/** Ticking single items helps only while an order of several items is being made. */
export const canTick = (order) => stageOf(order) === "COOKING" && (order?.items?.length ?? 0) > 1 && order.items.every((item) => item.lineId != null);
export const doneCount = (order) => (order?.items || []).filter((item) => item.ready).length;

export const FILTERS = [
  { key: "ALL", label: "All", test: () => true },
  { key: "NEW", label: "New", test: (order) => stageOf(order) === "NEW" },
  { key: "COOKING", label: "Cooking", test: (order) => stageOf(order) === "COOKING" },
  { key: "READY", label: "Ready", test: (order) => stageOf(order) === "READY" },
  { key: "LATE", label: "Late", test: isLate },
  { key: "UNPAID", label: "Unpaid", test: (order) => !isOrderPaid(order) },
];

/** Filters worth showing: the ones with orders, and the one in use. With only a few orders none are needed. */
export function filtersFor(orders, active) {
  if (orders.length < 4 && active === "ALL") return [];
  return FILTERS.map((filter) => ({ ...filter, count: orders.filter(filter.test).length })).filter((filter) => filter.count || filter.key === active || filter.key === "ALL");
}

/** The same answer with one item ticked, for showing a tap at once. Works on a list, a page or a single order. */
export function withTick(data, orderId, lineId, ready) {
  const one = (order) => (order?.id === orderId && order.items ? { ...order, items: order.items.map((item) => (item.lineId === lineId ? { ...item, ready } : item)) } : order);
  if (Array.isArray(data)) return data.map(one);
  if (Array.isArray(data?.content)) return { ...data, content: data.content.map(one) };
  return data ? one(data) : data;
}

/** The bill, line by line. Menu prices usually include GST, so "before GST" is a line of its own, not the first one. */
export function billOf(order) {
  const n = (value) => Number(value) || 0;
  const paid = n(order.customerPaid) || n(order.total), base = n(order.baseAmount), off = n(order.discountAmount);
  const included = Math.abs(base - off - paid) < 0.05;
  return [
    [included ? "Items, GST included" : "Items before GST", base],
    off > 0 && ["Discount", -off],
    n(order.totalTax) > 0 && ["Amount before GST", n(order.taxableAmount)],
    n(order.cgstAmount) > 0 && ["CGST", n(order.cgstAmount)],
    n(order.sgstAmount) > 0 && ["SGST", n(order.sgstAmount)],
    n(order.igstAmount) > 0 && ["IGST", n(order.igstAmount)],
  ].filter(Boolean);
}
