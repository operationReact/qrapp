// What the live order show on the home screen says and when. No drawing here; see components/home/live-order.

const STEP = { ORDER_PLACED: 0, ACKNOWLEDGED: 0, PREPARING: 1, READY: 2 };
const COLD = /juice|shake|smoothie|\bsoda\b|mojito|lassi|cooler|lemonade|mocktail|cold|\biced?\b|beverage|drink|buttermilk|chaas/i;
const HOT_CUP = /\btea\b|chai|coffee|latte|cappuccino|espresso|\bmilk\b(?! ?shake)/i;
const TAWA = /dosa|dosai|uttapam|chapath?i|\broti\b|parath?a|parotta|phulka|omelette|pancake|sandwich|toast/i;

export const stepOf = (order) => STEP[order?.status] ?? -1;

/** The number to say at the counter: "MEENAKSHI_TOWERS-20261224-0042" is "#42". */
export function orderCall(order) {
  const number = String(order?.orderNumber || "");
  return `#${/^.+-\d{8}-\d+$/.test(number) ? Number(number.split("-").at(-1)) : order?.id ?? ""}`;
}

const kindOfItem = (item) => {
  const name = item?.name || "", category = item?.category || "";
  if (item?.packed) return "pack";
  // The name decides first: "Masala Chai" is hot even in a category called "Beverages".
  for (const text of [name, category]) {
    if (COLD.test(text)) return "cold";
    if (HOT_CUP.test(text)) return "cup";
    if (TAWA.test(text) && text === name) return "tawa";
  }
  return "pan";
};

/**
 * Which show fits the food. One pan of rice must not stand for a milkshake, so orders that are only drinks,
 * only tawa food or only packets show the customer's own item instead.
 */
export function showFor(order) {
  const items = (order?.items || []).map((item) => ({ item, kind: kindOfItem(item) }));
  if (!items.length) return { kind: "pan", photo: null };
  const cooked = items.filter(({ kind }) => kind === "pan" || kind === "tawa");
  const pool = cooked.length ? cooked : items.some(({ kind }) => kind !== "pack") ? items.filter(({ kind }) => kind !== "pack") : items;
  const kind = pool.some((entry) => entry.kind === "pan") ? "pan" : pool[0].kind;
  if (kind === "pan") return { kind, photo: null };
  const photo = pool.find((entry) => entry.item.imageUrl)?.item.imageUrl || null;
  // Without a photo there is nothing honest to put on the plate except the closed golden lid.
  return { kind: photo ? kind : "lid", photo, of: kind };
}

const COPY = {
  pan: ["Cooking now", "Cooking it fresh for you"],
  tawa: ["On the tawa now", "Hot on the tawa for you"],
  cold: ["Mixing now", "Mixing it fresh for you"],
  cup: ["Brewing now", "Brewing it fresh for you"],
  pack: ["Packing now", "Packing it for you"],
};

export const itemCount = (order) => (order?.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

export function wordsFor(order, { spot = "", clock = () => "" } = {}) {
  const { kind, of } = showFor(order);
  const [bar, stage] = COPY[of || kind];
  const count = itemCount(order);
  const items = count ? `${count} ${count === 1 ? "item" : "items"}` : "";
  const where = spot || order?.locationName || "the counter";
  const step = stepOf(order);
  if (step === 2) return { bar: kind === "pan" || of === "tawa" ? "Food is ready!" : "It’s ready!", sub: where, stage: kind === "pan" || of === "tawa" ? "Your food is ready" : "Your order is ready" };
  if (step === 1) return { bar, sub: items, stage };
  const pickup = clock(order?.pickupAt);
  return { bar: "Order placed", sub: pickup ? `Pickup at ${pickup}` : "Waiting for the kitchen", stage: "The kitchen has your order" };
}

/** Ready first, then the one furthest along, then the oldest. Cancelled notices come last. */
export function inOrderOfInterest(orders) {
  return [...(orders || [])].filter((order) => order?.id != null).sort((a, b) =>
    stepOf(b) - stepOf(a) || String(a.createdAt).localeCompare(String(b.createdAt)) || a.id - b.id);
}

/**
 * How far the gold line has burned, 0 to 1. It only ever creeps towards the next step and never reaches it
 * by itself: we do not know how long the kitchen needs, so it must not look like a promise.
 */
export function burned(order, extraSeconds = 0) {
  const step = stepOf(order);
  if (step >= 2) return 1;
  const minutes = Math.max(0, (Number(order?.secondsInStatus) || 0) + extraSeconds) / 60;
  return step === 1 ? 0.55 + 0.35 * (1 - Math.exp(-minutes / 9)) : 0.06 + 0.34 * (1 - Math.exp(-minutes / 5));
}

// ---- what this phone has already shown, so each big moment plays once
const KEY = "bb-live-orders";
const read = (storage) => {
  try {
    const value = JSON.parse(storage.getItem(KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
};
export const hasShown = (id, moment, storage = globalThis.localStorage) => Boolean(read(storage)[id]?.includes?.(moment));
export function markShown(id, moment, storage = globalThis.localStorage) {
  const all = read(storage);
  if (all[id]?.includes?.(moment)) return;
  all[id] = [...(Array.isArray(all[id]) ? all[id] : []), moment];
  const keep = Object.keys(all).sort((a, b) => b - a).slice(0, 20);
  try { storage.setItem(KEY, JSON.stringify(Object.fromEntries(keep.map((key) => [key, all[key]])))); } catch { /* a full or blocked store only means it may play again */ }
}
