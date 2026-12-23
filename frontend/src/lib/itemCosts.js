const number = value => (value === "" || value === null || value === undefined ? null : Number(value));
const usable = value => value !== null && Number.isFinite(value) && value >= 0;

/** What the cost box shows: the edit in progress, else the saved cost. */
export const costText = (item, edits) => (edits[item.id] !== undefined ? edits[item.id] : item.estimatedCost == null ? "" : String(Number(item.estimatedCost)));
export const hasCost = (item, edits) => usable(number(costText(item, edits)));

/** Profit on one item, or null until both price and cost are known. */
export function profitOn(price, cost) {
  const p = Number(price), c = number(cost);
  if (!(p > 0) || !usable(c)) return null;
  const amount = Math.round((p - c) * 100) / 100;
  return { amount, percent: Math.round((amount / p) * 100) };
}

/** Only edits that are valid and differ from what is saved. */
export const costUpdates = (items, edits) => items
  .filter(item => edits[item.id] !== undefined && usable(number(edits[item.id])) && Number(edits[item.id]) !== (item.estimatedCost == null ? null : Number(item.estimatedCost)))
  .map(item => ({ id: item.id, estimatedCost: Number(edits[item.id]) }));

/** Fills only empty costs, as a share of each price; costs already set or typed are left alone. An estimate is a whole rupee unless that is too coarse. */
export function fillCosts(items, edits, percent) {
  const next = { ...edits };
  for (const item of items) if (!hasCost(item, edits) && Number(item.price) > 0) {
    const cost = Number(item.price) * percent / 100;
    next[item.id] = String(cost >= 5 ? Math.round(cost) : Math.round(cost * 100) / 100);
  }
  return next;
}

export function byCategory(items) {
  const groups = new Map();
  for (const item of items) {
    const name = item.category?.name || "No category";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(item);
  }
  return [...groups].map(([name, rows]) => ({ name, rows }));
}
