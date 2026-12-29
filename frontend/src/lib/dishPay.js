// A dish as its operator sees it: what it costs to make, the profit on it, and what they receive. Never the selling price.
const text = value => (value === null || value === undefined ? "" : String(Number(value)));
const number = value => (value === null || value === undefined || String(value).trim() === "" ? null : Number(value));
const paise = value => Math.round((value + Number.EPSILON) * 100) / 100;

export const isWaiting = dish => dish?.waitingCost != null;
/** The numbers to start from: the ones Bro & Bro is checking, else the ones on the menu. */
export const dishNumbers = dish => (isWaiting(dish)
  ? { estimatedCost: text(dish.waitingCost), targetProfit: text(dish.waitingProfitPercent) }
  : { estimatedCost: text(dish?.cost), targetProfit: text(dish?.profitPercent) });

/** What is wrong with a cost and profit, or null. */
export function numbersProblem(cost, profit) {
  const c = number(cost), p = number(profit);
  if (c === null || !(c > 0 && c <= 100000)) return "Enter what it costs to make";
  if (p === null || !(p >= 0 && p <= 1000)) return "Enter the profit you expect, from 0 to 1000%";
  return null;
}

const same = (a, b) => number(a) === number(b);
export const numbersChanged = (dish, cost, profit) => { const from = dishNumbers(dish); return !same(from.estimatedCost, cost) || !same(from.targetProfit, profit); };
/** A dish already priced from these numbers has nothing new to ask for. */
export const mustAsk = (dish, cost, profit) => !dish || dish.receives == null || dish.cost == null || numbersChanged(dish, cost, profit);

/** { cost, profit, receives, exact } in rupees. `exact` is what the menu gives now; otherwise it is what Bro & Bro will aim for. Null until the cost is known. */
export function dishPay(dish, cost, profitPercent) {
  const c = number(cost), p = number(profitPercent);
  if (c === null || !Number.isFinite(c) || c <= 0) return null;
  if (dish && dish.receives != null && !isWaiting(dish) && !numbersChanged(dish, cost, profitPercent)) return { cost: c, profit: paise(Number(dish.receives) - c), receives: Number(dish.receives), exact: true };
  if (p === null || !Number.isFinite(p)) return null;
  const profit = paise(c * p / 100);
  return { cost: c, profit, receives: paise(c + profit), exact: false };
}

/** Average profit over the dishes on the menu, or null when none has one. */
export function averageProfit(dishes) {
  const known = dishes.filter(dish => dish.receives != null && Number(dish.cost) > 0 && dish.profitPercent != null);
  return known.length ? Math.round(known.reduce((sum, dish) => sum + Number(dish.profitPercent), 0) / known.length) : null;
}
export const needsCost = dish => dish?.cost == null && !isWaiting(dish);

/** The rows to send from the sheet of every dish: only edited ones with both numbers right. `wrong` are edited but not ready. */
export function sheetChanges(items, dishOf, edits) {
  const updates = [], wrong = [];
  for (const { id } of items) {
    if (!edits[id]) continue;
    const row = { ...dishNumbers(dishOf(id)), ...edits[id] };
    if (!numbersChanged(dishOf(id), row.estimatedCost, row.targetProfit)) continue;
    if (numbersProblem(row.estimatedCost, row.targetProfit)) wrong.push(id);
    else updates.push({ id, estimatedCost: Number(row.estimatedCost), targetProfitPercent: Number(row.targetProfit) });
  }
  return { updates, wrong };
}
