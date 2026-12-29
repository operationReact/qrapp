import { rupees } from "./expenseBills.js";
import { hoursText } from "./promotions.js";

/* Times are business time without a zone, exactly as the server stores them. They are never passed through Date/UTC. */
const text = v => v == null ? "" : String(v);
const minimumOf = rules => {
  const amounts = (rules || []).filter(r => r.ruleType === "MIN_ORDER_AMOUNT").map(r => { try { return Number(JSON.parse(r.params).minAmount); } catch { return NaN; } }).filter(n => n > 0);
  return amounts.length ? String(Math.max(...amounts)) : "";
};

/* Rules the form asks about. Any other rule is kept as it is. */
const ASKED = ["MIN_ORDER_AMOUNT", "INACTIVE_DAYS", "PAST_ORDERS", "TIME_WINDOW"];
const paramsOf = (p, type) => { const rule = (p?.rules || []).find(r => r.ruleType === type); if (!rule) return null; try { return JSON.parse(rule.params) || {}; } catch { return {}; } };

/** draft fills in a new promotion; it is ignored when one is being edited. */
export function promotionForm(p, draft = {}) {
  const away = paramsOf(p, "INACTIVE_DAYS"), regulars = paramsOf(p, "PAST_ORDERS"), window = paramsOf(p, "TIME_WINDOW");
  return {
    rewardType: p?.rewardType || "FLAT_DISCOUNT", value: Number(p?.rewardValue) > 0 ? text(Number(p.rewardValue)) : "", cap: p?.rewardMaxCap ? text(Number(p.rewardMaxCap)) : "",
    minimum: minimumOf(p?.rules), promoType: p?.promoType || "COUPON_CODE", code: p?.code || "", title: p?.title || "", titleEdited: Boolean(p),
    description: p?.description || "", startsAt: text(p?.startsAt).slice(0, 16), expiresAt: text(p?.expiresAt).slice(0, 16),
    audience: p?.isFirstOrderOnly ? "NEW" : regulars ? "REGULARS" : away ? "AWAY" : "EVERYONE", audienceDays: text(away?.days || 30), audienceOrders: text(regulars?.orders || 5),
    timed: Boolean(window), days: window?.days || [], from: window?.from || "", to: window?.to || "",
    perUser: text(p?.perUserLimit), total: text(p?.totalUsageLimit), stackMode: p?.stackMode || "NONE",
    scopes: (p?.scopes || []).map(s => ({ scopeType: s.scopeType, scopeId: String(s.scopeId) })),
    otherRules: (p?.rules || []).filter(r => !ASKED.includes(r.ruleType)).map(({ ruleType, params }) => ({ ruleType, params })),
    ...(p ? {} : draft),
  };
}

export function rewardText({ rewardType, value, cap }) {
  if (rewardType === "FREE_DELIVERY") return "Free delivery";
  if (!(Number(value) > 0)) return "";
  return rewardType === "PERCENTAGE_DISCOUNT" ? `${Number(value)}% off${Number(cap) > 0 ? `, up to ${rupees(cap)}` : ""}` : `${rupees(value)} off`;
}
/** Named after the offer until someone types their own name. */
export function promotionTitle(form) {
  if (form.titleEdited) return form.title;
  const reward = rewardText(form);
  return reward && Number(form.minimum) > 0 ? `${reward} on orders of ${rupees(form.minimum)} or more` : reward;
}
export const cleanCode = v => v.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 50);
export function suggestedCode(form) {
  const n = Math.round(Number(form.value));
  return form.rewardType === "FREE_DELIVERY" ? "FREEDEL" : !(n > 0) ? "" : form.audience === "NEW" ? `WELCOME${n}` : form.audience === "AWAY" ? `COMEBACK${n}` : form.audience === "REGULARS" ? `REGULAR${n}` : `SAVE${n}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayText = v => `${Number(v.slice(8, 10))} ${MONTHS[Number(v.slice(5, 7)) - 1]}`;
export function conditions(form, now) {
  return [
    Number(form.minimum) > 0 && `Orders of ${rupees(form.minimum)} or more`,
    form.audience === "NEW" && "First order only",
    form.audience === "REGULARS" && `After ${form.audienceOrders || 0} orders`,
    form.audience === "AWAY" && `After ${form.audienceDays || 0} days away`,
    form.timed && hoursText(form),
    form.scopes.some(s => s.scopeType !== "RESTAURANT") && "Selected food only",
    form.startsAt > now && `From ${dayText(form.startsAt)}`,
    form.expiresAt && `Until ${dayText(form.expiresAt)}`,
  ].filter(Boolean);
}
export const businessNow = (date = new Date()) => date.toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 16).replace(" ", "T");
/** The last minute of the day that many days after the start. */
export function endAfter(days, start) {
  const [y, m, d] = start.slice(0, 10).split("-").map(Number);
  return `${new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)}T23:59`;
}

const money = v => /^\d{1,8}(\.\d{1,2})?$/.test(v) && Number(v) > 0;
const whole = v => /^\d{1,9}$/.test(v) && Number(v) > 0;
/** The first thing to fix, with the field it belongs to; null when ready. */
export function promotionProblem(form) {
  if (form.rewardType !== "FREE_DELIVERY") {
    if (!money(form.value)) return { field: "value", message: "Enter the discount." };
    if (form.rewardType === "PERCENTAGE_DISCOUNT" && Number(form.value) > 100) return { field: "value", message: "A percentage can't be more than 100." };
    if (form.rewardType === "PERCENTAGE_DISCOUNT" && form.cap && !money(form.cap)) return { field: "cap", message: "Check the most you'll give." };
  }
  if (form.minimum && !money(form.minimum)) return { field: "minimum", message: "Check the minimum order." };
  if (form.promoType === "COUPON_CODE" && !form.code) return { field: "code", message: "Enter a coupon code." };
  if (!promotionTitle(form).trim()) return { field: "title", message: "Give the promotion a name." };
  if (form.timed && !form.from && !form.to && !form.days.length) return { field: "from", message: "Choose the days or the hours." };
  if (form.timed && form.from && form.to && form.to <= form.from) return { field: "to", message: "The hours must end after they start." };
  if (form.audience === "REGULARS" && !whole(form.audienceOrders)) return { field: "audienceOrders", message: "Enter a number of orders." };
  if (form.audience === "AWAY" && !whole(form.audienceDays)) return { field: "audienceDays", message: "Enter a number of days." };
  if (form.expiresAt && form.startsAt && form.expiresAt <= form.startsAt) return { field: "expiresAt", message: "The end must be after the start." };
  if (form.perUser && !whole(form.perUser)) return { field: "perUser", message: "Enter a whole number, or leave it empty." };
  if (form.total && !whole(form.total)) return { field: "total", message: "Enter a whole number, or leave it empty." };
  return null;
}
/** Worth knowing before saving, but not a mistake. */
export function giveawayWarning(form) {
  if (form.rewardType === "FLAT_DISCOUNT" && money(form.value) && !(Number(form.minimum) > Number(form.value))) return `Orders of ${rupees(form.value)} or less would be free. Set a higher minimum order to avoid that.`;
  if (form.rewardType === "PERCENTAGE_DISCOUNT" && Number(form.value) === 100 && !form.cap) return "Every matching order would be free.";
  return "";
}

/** What the offer does to one order. The smallest order it covers, or ₹200 when it covers any. */
export function workedExample(form) {
  const value = Number(form.value);
  if (form.rewardType === "FREE_DELIVERY" || !money(form.value) || (form.rewardType === "PERCENTAGE_DISCOUNT" && value > 100)) return null;
  const order = Math.max(Number(form.minimum) || 200, 1), percent = form.rewardType === "PERCENTAGE_DISCOUNT";
  const full = percent ? Math.round(order * value) / 100 : value, cap = percent && Number(form.cap) > 0 ? Number(form.cap) : Infinity, off = Math.min(full, cap, order);
  const sum = percent ? `${value}% of ${rupees(order)} is ${rupees(full)}${full > cap ? `, limited to ${rupees(cap)}` : ""}.` : `${rupees(value)} comes off.`;
  const most = cap < Infinity && full <= cap ? ` You never give more than ${rupees(cap)} on one order.` : "";
  return { order, off, pay: order - off, text: `${sum} The customer pays ${rupees(order - off)}.${most}` };
}

const seconds = v => v ? `${v}:00` : null;
export function promotionPayload(form) {
  const free = form.rewardType === "FREE_DELIVERY";
  return {
    code: form.promoType === "COUPON_CODE" ? form.code : null, title: promotionTitle(form).trim(), description: form.description.trim() || null,
    promoType: form.promoType, stackMode: form.stackMode, startsAt: seconds(form.startsAt), expiresAt: seconds(form.expiresAt),
    totalUsageLimit: form.total ? Number(form.total) : null, perUserLimit: form.perUser ? Number(form.perUser) : null, isFirstOrderOnly: form.audience === "NEW",
    rules: [...form.otherRules, ...(form.minimum ? [{ ruleType: "MIN_ORDER_AMOUNT", params: JSON.stringify({ minAmount: Number(form.minimum) }) }] : []),
      ...(form.audience === "REGULARS" ? [{ ruleType: "PAST_ORDERS", params: JSON.stringify({ orders: Number(form.audienceOrders) }) }] : []),
      ...(form.audience === "AWAY" ? [{ ruleType: "INACTIVE_DAYS", params: JSON.stringify({ days: Number(form.audienceDays) }) }] : []),
      ...(form.timed ? [{ ruleType: "TIME_WINDOW", params: JSON.stringify({ days: [...form.days].sort(), ...(form.from && { from: form.from }), ...(form.to && { to: form.to }) }) }] : [])],
    scopes: form.scopes.map(s => ({ scopeType: s.scopeType, scopeId: Number(s.scopeId) })),
    reward: { rewardType: form.rewardType, value: free ? 0 : Number(form.value), maxCap: form.rewardType === "PERCENTAGE_DISCOUNT" && form.cap ? Number(form.cap) : null },
  };
}
