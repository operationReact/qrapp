import { rupees } from "./expenseBills.js";

/* Times are business time without a zone, exactly as the server stores them. They are never passed through Date/UTC. */
const text = v => v == null ? "" : String(v);
const minimumOf = rules => {
  const amounts = (rules || []).filter(r => r.ruleType === "MIN_ORDER_AMOUNT").map(r => { try { return Number(JSON.parse(r.params).minAmount); } catch { return NaN; } }).filter(n => n > 0);
  return amounts.length ? String(Math.max(...amounts)) : "";
};

export function promotionForm(p) {
  return {
    rewardType: p?.rewardType || "FLAT_DISCOUNT", value: Number(p?.rewardValue) > 0 ? text(Number(p.rewardValue)) : "", cap: p?.rewardMaxCap ? text(Number(p.rewardMaxCap)) : "",
    minimum: minimumOf(p?.rules), promoType: p?.promoType || "COUPON_CODE", code: p?.code || "", title: p?.title || "", titleEdited: Boolean(p),
    description: p?.description || "", startsAt: text(p?.startsAt).slice(0, 16), expiresAt: text(p?.expiresAt).slice(0, 16),
    firstOrder: Boolean(p?.isFirstOrderOnly), perUser: text(p?.perUserLimit), total: text(p?.totalUsageLimit), stackMode: p?.stackMode || "NONE",
    scopes: (p?.scopes || []).map(s => ({ scopeType: s.scopeType, scopeId: String(s.scopeId) })),
    otherRules: (p?.rules || []).filter(r => r.ruleType !== "MIN_ORDER_AMOUNT").map(({ ruleType, params }) => ({ ruleType, params })),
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
  return form.rewardType === "FREE_DELIVERY" ? "FREEDEL" : !(n > 0) ? "" : form.firstOrder ? `WELCOME${n}` : `SAVE${n}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayText = v => `${Number(v.slice(8, 10))} ${MONTHS[Number(v.slice(5, 7)) - 1]}`;
export function conditions(form, now) {
  return [
    Number(form.minimum) > 0 && `Orders of ${rupees(form.minimum)} or more`,
    form.firstOrder && "First order only",
    form.scopes.length > 0 && "Selected food only",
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

const seconds = v => v ? `${v}:00` : null;
export function promotionPayload(form) {
  const free = form.rewardType === "FREE_DELIVERY";
  return {
    code: form.promoType === "COUPON_CODE" ? form.code : null, title: promotionTitle(form).trim(), description: form.description.trim() || null,
    promoType: form.promoType, stackMode: form.stackMode, startsAt: seconds(form.startsAt), expiresAt: seconds(form.expiresAt),
    totalUsageLimit: form.total ? Number(form.total) : null, perUserLimit: form.perUser ? Number(form.perUser) : null, isFirstOrderOnly: form.firstOrder,
    rules: [...form.otherRules, ...(form.minimum ? [{ ruleType: "MIN_ORDER_AMOUNT", params: JSON.stringify({ minAmount: Number(form.minimum) }) }] : [])],
    scopes: form.scopes.map(s => ({ scopeType: s.scopeType, scopeId: Number(s.scopeId) })),
    reward: { rewardType: form.rewardType, value: free ? 0 : Number(form.value), maxCap: form.rewardType === "PERCENTAGE_DISCOUNT" && form.cap ? Number(form.cap) : null },
  };
}
