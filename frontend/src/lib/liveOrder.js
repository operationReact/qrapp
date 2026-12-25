// What the live order show on the home screen says and when. No drawing here; see components/home/live-order.

const STEP = { ORDER_PLACED: 0, ACKNOWLEDGED: 0, PREPARING: 1, READY: 2 };
// How each kind of food is made. The first match wins, so "Upma Dosa" is a dosa and "Butter Milk" is a cold drink.
const MADE = [
  ["cold", /juice|shake|smoothie|\bsoda\b|mojito|lassi|cooler|lemonade|mocktail|\bcold\b|\biced?\b|butter ?milk|chaas|falooda|\bwater\b/i],
  ["cup", /\btea\b|chai\b|coffee|latte|cappuccino|espresso|(hot|badam|turmeric|masala) milk|\bsoup\b/i],
  ["tawa", /dosa|uth?app?am|chapath?i|\broti\b|parath?a|parotta|phulka|\bnaan\b|omelet|pancake|pesarattu|chilla/i],
  ["grill", /sandwich|toast|burger|grill|panini|\bpizza\b|tikka|kebab|quesadilla/i],
  ["fry", /bajji|bonda|\bpuri\b|\bpoori\b|\bvada\b|samosa|pakod|pakora|fries|cutlet|spring roll|nugget|bhatura|\b65\b/i],
  ["steam", /idl[iy]|momo|dhokla|puttu|idiyappam/i],
  ["pan", /biriyani|biryani|pulao|fried rice|\bmeals?\b|thali/i],
  ["hob", /\brice\b|pulihora|upma|uggani|\bpoha\b|pongal|pasta|noodle|maggi|manchurian|curry|\bdal\b|masala|gravy|bhaji|khichdi|keema|\begg\b/i],
];
/** Made with fire or steam, so "cooking" and "food" are the right words. */
const COOKED = new Set(["tawa", "grill", "fry", "steam", "pan", "hob"]);

export const stepOf = (order) => STEP[order?.status] ?? -1;

/** The number to say at the counter: "MEENAKSHI_TOWERS-20261224-0042" is "#42". */
export function orderCall(order) {
  const number = String(order?.orderNumber || "");
  return `#${/^.+-\d{8}-\d+$/.test(number) ? Number(number.split("-").at(-1)) : order?.id ?? ""}`;
}

/** How this item is made; "fresh" when the name and category do not tell, which promises nothing wrong. */
export function kindOf(item) {
  if (item?.packed) return "pack";
  for (const text of [item?.name, item?.category]) {
    const found = text && MADE.find(([, words]) => words.test(text));
    if (found) return found[0];
  }
  return "fresh";
}

const label = (item) => `${item.name || "Item"}${item.quantity > 1 ? ` × ${item.quantity}` : ""}`;

/**
 * An order split into the scenes shown one after another. Every item gets its own picture and its own words, so a
 * soda is never "on the tawa" because a chapathi came along. Items without a picture of their own share a scene.
 */
export function scenesOf(order) {
  const scenes = [];
  const add = (item, together) => {
    const kind = kindOf(item), photo = kind === "pan" ? null : item.imageUrl || null, done = stepOf(order) === 1 && Boolean(item.ready);
    const same = scenes.find((scene) => scene.kind === kind && scene.done === done && (together || (!scene.photo && !photo)));
    if (same) { same.names.push(label(item)); same.photo ||= photo; } else scenes.push({ kind, photo, done, names: [label(item)] });
  };
  const items = order?.items || [];
  items.forEach((item) => add(item, false));
  if (scenes.length > 5) { scenes.length = 0; items.forEach((item) => add(item, true)); } // a big office order must not take a minute to go round
  if (!scenes.length) scenes.push({ kind: "fresh", photo: null, done: false, names: [] });
  // Food first, packets last, otherwise as ordered.
  const rank = ({ kind }) => (COOKED.has(kind) ? 0 : kind === "pack" ? 2 : 1);
  return scenes.map((scene, i) => ({ ...scene, i })).sort((a, b) => rank(a) - rank(b) || a.i - b.i)
    .map(({ i, ...scene }) => ({ ...scene, key: `${scene.kind}${i}${scene.done ? "+" : ""}`, name: scene.names.join(", ") }));
}

export const hasFood = (order) => (order?.items || []).some((item) => COOKED.has(kindOf(item)));

const COPY = {
  pan: ["Cooking now", "Cooking it fresh for you"],
  hob: ["Cooking now", "Cooking it fresh for you"],
  tawa: ["On the tawa now", "Hot on the tawa for you"],
  grill: ["On the grill now", "Grilling it golden for you"],
  fry: ["Frying now", "Frying it crisp for you"],
  steam: ["Steaming now", "Steaming it soft for you"],
  cold: ["Mixing now", "Mixing it fresh for you"],
  cup: ["Brewing now", "Brewing it hot for you"],
  pack: ["Packing now", "Packing it for you"],
  fresh: ["Making it now", "Making it fresh for you"],
};

export const itemCount = (order) => (order?.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

/** The words for one scene of an order: `bar` and `sub` on the home screen, `stage` on the full screen. */
export function wordsFor(order, scene = scenesOf(order)[0], { spot = "", clock = () => "" } = {}) {
  const step = stepOf(order), food = hasFood(order);
  if (order?.status === "CANCELLED") return { bar: "Order cancelled", sub: order.paid ? "Tap to see your refund" : "Tap to see your orders", stage: "" };
  if (step === 2) return { bar: food ? "Food is ready!" : "It’s ready!", sub: spot || order?.locationName || "At the counter", stage: food ? "Your food is ready" : "Your order is ready" };
  if (step === 1 && scene.done) return { bar: "This one’s ready", sub: scene.name, stage: `${scene.name} ${scene.names.length > 1 ? "are" : "is"} ready` };
  if (step === 1) { const [bar, stage] = COPY[scene.kind]; return { bar, sub: scene.name, stage }; }
  const pickup = clock(order?.pickupAt);
  return { bar: "Order placed", sub: pickup ? `Pickup at ${pickup}` : "Waiting for the kitchen", stage: "The kitchen has your order" };
}

/** Everything the bar goes round: each order in turn, and while it is being made, each of its scenes in turn. */
export const slidesOf = (orders) => orders.flatMap((order) => {
  const scenes = scenesOf(order);
  return (stepOf(order) === 1 ? scenes : scenes.slice(0, 1)).map((scene) => ({ key: `${order.id}/${order.status}/${scene.key}`, order, scene }));
});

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
