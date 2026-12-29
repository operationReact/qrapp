import { rupees } from "./expenseBills.js";
import { rewardText } from "./promotionForm.js";

/* What each promotion is for, read from its own rules, and what customers' orders say about it.
   Times are business time without a zone, as the server stores them, and are compared as text. */
export function ruleParams(promo, type) {
  const rule = (promo?.rules || []).find(r => r.ruleType === type);
  if (!rule) return null;
  try { return JSON.parse(rule.params) || {}; } catch { return {}; }
}
/** A code one customer earned. It is listed with the milestones, not with the offers for everyone. */
export const isPersonal = promo => ruleParams(promo, "CUSTOMER") != null;

export const GOALS = [
  { id: "welcome", name: "Win new customers", about: "Money off a first order" },
  { id: "basket", name: "Raise the order value", about: "Money off above a minimum order" },
  { id: "quiet", name: "Fill quiet hours", about: "Only on the days and hours you choose" },
  { id: "regulars", name: "Thank regulars", about: "After a number of orders" },
  { id: "comeback", name: "Bring customers back", about: "For customers who stopped ordering" },
  { id: "everyone", name: "Offer for everyone", about: "Festivals, launches and events" },
];
export function goalOf(promo) {
  if (ruleParams(promo, "INACTIVE_DAYS")) return "comeback";
  if (ruleParams(promo, "PAST_ORDERS")) return "regulars";
  if (promo.isFirstOrderOnly) return "welcome";
  if (ruleParams(promo, "TIME_WINDOW")) return "quiet";
  return Number(ruleParams(promo, "MIN_ORDER_AMOUNT")?.minAmount) > 0 ? "basket" : "everyone";
}

export const STATUSES = [["live", "Live"], ["upcoming", "Upcoming"], ["used", "Used up"], ["ended", "Ended"], ["off", "Off"]];
export function promoStatus(promo, now) {
  const at = v => String(v).slice(0, 16);
  if (promo.expiresAt && at(promo.expiresAt) < now) return "ended";
  if (promo.totalUsageLimit && Number(promo.totalUsed) >= promo.totalUsageLimit) return "used";
  if (!promo.isActive) return "off";
  return promo.startsAt && at(promo.startsAt) > now ? "upcoming" : "live";
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const clock = v => { const [h, m] = v.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
export function daysText(days) {
  const list = [...new Set(days || [])].sort();
  const key = list.join("");
  if (!key || key === "1234567") return "Every day";
  return key === "12345" ? "Weekdays" : key === "67" ? "Weekends" : list.map(d => DAYS[d - 1]).join(", ");
}
export function hoursText({ days, from, to } = {}) {
  const hours = from && to ? `${clock(from)} to ${clock(to)}` : from ? `from ${clock(from)}` : to ? `until ${clock(to)}` : "";
  return [daysText(days), hours].filter(Boolean).join(", ");
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dateText = (v, now) => v ? `${Number(v.slice(8, 10))} ${MONTHS[Number(v.slice(5, 7)) - 1]}${now && v.slice(0, 4) !== now.slice(0, 4) ? ` ${v.slice(0, 4)}` : ""}` : "";
export const timeText = v => v ? clock(v.slice(11, 16)) : "";

export function whoText(promo) {
  if (isPersonal(promo)) return "Only the customer who earned it";
  const away = ruleParams(promo, "INACTIVE_DAYS"), regular = ruleParams(promo, "PAST_ORDERS");
  return [
    promo.isFirstOrderOnly && "Customers placing their first order",
    away && `Customers with no order in the last ${away.days} days`,
    regular && `Customers who have placed ${regular.orders} or more orders`,
  ].filter(Boolean).join(". ") || "Every customer";
}
/** The promotion as plain questions and answers. */
export function howItWorks(promo, now, placeName = id => `Food court ${id}`) {
  const min = Number(ruleParams(promo, "MIN_ORDER_AMOUNT")?.minAmount) || 0, window = ruleParams(promo, "TIME_WINDOW");
  const scopes = promo.scopes || [], food = scopes.filter(s => s.scopeType !== "RESTAURANT").length, places = scopes.filter(s => s.scopeType === "RESTAURANT");
  const starts = promo.startsAt && promo.startsAt.slice(0, 16) > now ? `From ${dateText(promo.startsAt, now)}` : "", ends = promo.expiresAt ? `until ${dateText(promo.expiresAt, now)}` : "";
  const run = [starts, ends].filter(Boolean).join(" ") || "No end date";
  return [
    ["Who", whoText(promo)],
    ["Which orders", [min > 0 ? `${rupees(min)} or more` : "Any amount", food > 0 && "with selected food"].filter(Boolean).join(", ")],
    ["When", [window && hoursText(window), run[0].toUpperCase() + run.slice(1)].filter(Boolean).join(". ")],
    ["Where", places.length ? places.map(s => placeName(s.scopeId)).join(", ") : "Every food court"],
    ["They get", rewardText({ rewardType: promo.rewardType, value: promo.rewardValue, cap: promo.rewardMaxCap }) || "Nothing set"],
    ["Using it", promo.promoType === "AUTOMATIC_DISCOUNT" ? "Comes off the bill by itself, no code" : `Code ${promo.code}. The cart applies it when it's their best offer`],
    ["Limit", [promo.perUserLimit ? times(promo.perUserLimit, "per customer") : "", promo.totalUsageLimit ? times(promo.totalUsageLimit, "in total") : ""].filter(Boolean).join(", ") || "No limit"],
  ];
}
const times = (n, rest) => `${n === 1 ? "Once" : `${n} times`} ${rest}`;
/** One line for the list: only what narrows the offer. */
export function shortTerms(promo, now) {
  const min = Number(ruleParams(promo, "MIN_ORDER_AMOUNT")?.minAmount) || 0, away = ruleParams(promo, "INACTIVE_DAYS"), regular = ruleParams(promo, "PAST_ORDERS"), window = ruleParams(promo, "TIME_WINDOW");
  return [
    promo.isFirstOrderOnly && "First order", away && `Away ${away.days} days`, regular && `After ${regular.orders} orders`,
    min > 0 && `${rupees(min)} or more`, window && hoursText(window),
    promo.startsAt && promo.startsAt.slice(0, 16) > now && `From ${dateText(promo.startsAt, now)}`,
    promo.expiresAt && `Until ${dateText(promo.expiresAt, now)}`,
  ].filter(Boolean).join(" · ") || "Any order, no end date";
}

/** The quietest three hours between opening and closing; null until there are enough orders to say. */
export function quietHours(hours = []) {
  const count = Object.fromEntries(hours.map(h => [h.hour, h.orders])), open = hours.filter(h => h.orders > 0).map(h => h.hour);
  const first = Math.min(...open) + 1, last = Math.max(...open) - 1;
  if (hours.reduce((n, h) => n + h.orders, 0) < 20 || last - first < 2) return null;
  let best = null;
  for (let from = first; from + 2 <= last; from++) {
    const orders = [0, 1, 2].reduce((n, i) => n + (count[from + i] || 0), 0);
    if (!best || orders < best.orders) best = { from, to: from + 3, orders };
  }
  return best;
}
const hh = n => `${String(n).padStart(2, "0")}:00`;
const many = (n, one, more = `${one}s`) => `${Number(n).toLocaleString("en-IN")} ${n === 1 ? one : more}`;
export const averageOrder = results => results?.orders?.count > 0 ? Math.round(results.orders.sales / results.orders.count) : 0;
/** What customers' orders say about each goal, so the choice starts from facts. */
export function goalFact(id, results) {
  if (!results) return "";
  const { customers: c, days } = results, quiet = quietHours(results.hours);
  return {
    welcome: `${many(c.firstOrders, "first order")} in ${days} days`,
    basket: averageOrder(results) ? `Average order is ${rupees(averageOrder(results))}` : `No orders in ${days} days`,
    quiet: quiet ? `Quietest ${clock(hh(quiet.from))} to ${clock(hh(quiet.to))}, ${many(quiet.orders, "order")}` : "Not enough orders to tell yet",
    regulars: `${many(c.regulars, "customer")} with 5+ orders`,
    comeback: `${many(c.away, "customer")} away 30+ days`,
    everyone: `${many(results.orders.count, "order")} in ${days} days`,
  }[id];
}
/** A sensible start for each goal. Everything stays editable. */
export function goalDraft(id, results) {
  const average = averageOrder(results), quiet = quietHours(results?.hours);
  const percent = { rewardType: "PERCENTAGE_DISCOUNT", value: "10" };
  return {
    welcome: { audience: "NEW", rewardType: "FLAT_DISCOUNT", value: "30", minimum: "150", perUser: "1" },
    // A third above what people spend now, rounded up to the next ₹50: close enough to reach for.
    basket: { ...percent, cap: "50", minimum: String(Math.max(150, Math.ceil(average * 1.33 / 50) * 50)) },
    quiet: { ...percent, cap: "40", timed: true, days: [1, 2, 3, 4, 5], from: hh(quiet?.from ?? 15), to: hh(quiet?.to ?? 18) },
    regulars: { ...percent, cap: "50", audience: "REGULARS", audienceOrders: "5", perUser: "1" },
    comeback: { ...percent, value: "15", cap: "60", audience: "AWAY", audienceDays: "30", perUser: "1" },
    everyone: { ...percent, cap: "50" },
  }[id] || {};
}

export const REWARD_STATES = [["ready", "Ready"], ["waiting", "Waiting"], ["used", "Used"], ["ended", "Expired"], ["off", "Off"]];
/** Waiting: the orders behind it aren't completed yet, so the code doesn't work yet. */
export function rewardState(reward, promo, now) {
  if (reward.usedOnOrder) return "used";
  if (!promo) return "off";
  const status = promoStatus(promo, now);
  if (status !== "live") return status === "used" ? "used" : status === "ended" ? "ended" : "off";
  const needed = Number(ruleParams(promo, "CUSTOMER")?.minSpend) || 0;
  return Number(reward.completedSpend) < needed ? "waiting" : "ready";
}
export function levelResults(level, rewards = []) {
  const at = rewards.filter(r => Number(r.level) === Number(level.thresholdAmount));
  return { earned: at.length, used: at.filter(r => r.usedOnOrder).length, given: at.reduce((n, r) => n + Number(r.saved || 0), 0) };
}
