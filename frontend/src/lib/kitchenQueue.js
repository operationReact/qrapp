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

/** The three shelves, always all of them, with the order that has waited longest first. */
export const shelvesOf = (orders) => Object.keys(STAGES).map((stage) => ({
  stage, label: STAGES[stage].label,
  orders: orders.filter((order) => stageOf(order) === stage).sort((a, b) => (Number(b.stageAgeMinutes) || 0) - (Number(a.stageAgeMinutes) || 0)),
}));

/** The colour of an order: its stage, unless it is late or waiting for money. */
export const toneOf = (order) => (isLate(order) ? "LATE" : stageOf(order) === "READY" && !isOrderPaid(order) ? "PAY" : stageOf(order));

/**
 * Everything still to be made, dish by dish, so the same dish for several orders is cooked in one go.
 * `last` marks the item that finishes its order.
 */
export function dishesOf(orders) {
  const dishes = new Map();
  for (const order of shelvesOf(orders).slice(0, 2).reverse().flatMap((shelf) => shelf.orders)) {
    const open = (order.items || []).filter((item) => !item.ready || stageOf(order) === "NEW");
    // All items ticked, but nobody said the order is ready: it stays in sight until someone does.
    for (const item of open.length ? open : order.items || []) {
      const name = item.name || "Item";
      const dish = dishes.get(name) || { name, item, count: 0, lines: [] };
      dish.count += Number(item.quantity) || 1;
      dish.lines.push({ order, item, last: open.length < 2 });
      dishes.set(name, dish);
    }
  }
  return [...dishes.values()].sort((a, b) => b.count - a.count);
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

/** The same answer with one item ticked, for showing a tap at once. */
export const withTick = (data, orderId, lineId, ready) => withOrder(data, orderId, (order) => (order.items ? { ...order, items: order.items.map((item) => (item.lineId === lineId ? { ...item, ready } : item)) } : order));

/** What the server will say about an order that was just moved: a fresh clock, and ticks that fit the new stage. */
export const moved = (order, status) => ({ ...order, status, stageAgeMinutes: 0, delayed: false, items: order.items?.map((item) => ({ ...item, ready: status === "READY" || status === "COMPLETED" })) });

/** The same answer with one order changed. Works on a list, a page or a single order. */
export function withOrder(data, orderId, change) {
  const one = (order) => (order?.id === orderId ? change(order) : order);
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

export function phoneOf(value) {
  const digits = String(value ?? "").replace(/\D/g, ""), local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (local.length === 10) return { label: `+91 ${local.slice(0, 5)} ${local.slice(5)}`, href: `tel:+91${local}` };
  return digits.length > 5 ? { label: String(value).trim(), href: `tel:+${digits}` } : null;
}

/** A pre-order's way through the kitchen. The tone is its colour in kitchen-queue.css. */
export const PRE_STAGES = {
  ORDER_PLACED: { label: "Booked", tone: "BOOKED", next: "PREPARING", action: "Start preparing" },
  PREPARING: { label: "Cooking", tone: "COOKING", next: "READY", action: "Mark ready" },
  READY: { label: "Ready", tone: "READY", next: "COMPLETED", action: "Hand over" },
  COMPLETED: { label: "Done", tone: "DONE", next: null },
};

/** What is still to be cooked for these pre-orders, most plates first. */
export function prepList(orders) {
  const dishes = new Map();
  for (const order of orders) if (order.status === "ORDER_PLACED" || order.status === "PREPARING") for (const item of order.items || []) {
    if (order.status === "PREPARING" && item.ready) continue;
    const key = item.itemId ?? item.name, dish = dishes.get(key) || { name: item.name || "Item", item, count: 0 };
    dish.count += Number(item.quantity) || 1;
    dishes.set(key, dish);
  }
  return [...dishes.values()].sort((a, b) => b.count - a.count);
}

/** "11:30 am" from the India time the server sends without a zone. */
export function pickupTime(value) {
  const [, hour, minute] = /T(\d\d):(\d\d)/.exec(String(value ?? "")) || [];
  return hour ? `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? "am" : "pm"}` : "—";
}
export function dayOf(day) {
  const date = new Date(`${day}T00:00:00Z`), words = (options) => new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(date);
  return { weekday: words({ weekday: "short" }), day: words({ day: "numeric" }), month: words({ month: "short" }) };
}

/** Finished orders under the day they were finished, newest day first. */
export function byDay(orders) {
  const days = [];
  for (const order of orders) {
    const day = String(order.completedAt || order.createdAt || "").slice(0, 10);
    let group = days.find((one) => one.day === day);
    if (!group) days.push(group = { day, orders: [] });
    group.orders.push(order);
  }
  return days.sort((a, b) => b.day.localeCompare(a.day));
}
