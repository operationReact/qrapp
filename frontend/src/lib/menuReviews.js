import { autoPrice, profitToSave } from "./itemPricing.js";

export const REVIEW_STATUS = {
  WAITING: { label: "To check", forSender: "Waiting for Bro & Bro to check" },
  SENT: { label: "Changes sent", forSender: "Changes suggested, check your email" },
  LIVE: { label: "On the menu", forSender: "On the menu" },
  CLOSED: { label: "Closed", forSender: "Closed without changes" },
};
export const isOpen = review => review?.status === "WAITING" || review?.status === "SENT";

const text = value => (value === null || value === undefined ? "" : String(Number(value)));
export const money = value => `₹${Number(Number(value).toFixed(2)).toLocaleString("en-IN")}`;
/** What the operator expects for one item: the cost plus the profit on it. */
export const operatorGets = (cost, profitPercent) => Math.round(Number(cost) * (100 + Number(profitPercent))) / 100;

/** The numbers in force for an item: ours where we suggested one, the operator's everywhere else. */
export const numbersOf = item => ({ cost: Number(item.suggestedCost ?? item.cost), profit: Number(item.suggestedProfitPercent ?? item.profitPercent) });
export const isChanged = item => { const { cost, profit } = numbersOf(item); return cost !== Number(item.cost) || profit !== Number(item.profitPercent) || Boolean(item.note); };
export function priceOf(item, terms) {
  const { cost, profit } = numbersOf(item);
  return item.sellingPrice == null ? autoPrice(cost, profit, item.gstRate, terms) : Number(item.sellingPrice);
}

/** The item as the pricing dial wants it. `asSent` ignores anything we suggested. */
export function pricingForm(item, terms, asSent = false) {
  const from = asSent ? { ...item, suggestedCost: null, suggestedProfitPercent: null, sellingPrice: null } : item, { cost, profit } = numbersOf(from);
  return { price: text(priceOf(from, terms)), estimatedCost: text(cost), targetProfit: text(profit), autoPrice: from.sellingPrice == null };
}

/** What to save from the dial, or `problem` in words when it can't be saved. */
export function suggestionFrom(form, note) {
  const cost = Number(form.estimatedCost), profit = profitToSave(form.targetProfit), price = Number(form.price);
  if (!(cost > 0)) return { problem: "Enter what it costs to make." };
  if (!(price > 0)) return { problem: "Enter a selling price." };
  if (profit === null) return { problem: Number(form.targetProfit) < 0 ? "The operator loses money at this price." : "Enter a profit from 0 to 1000%." };
  return { suggestion: { cost, profitPercent: profit, sellingPrice: form.autoPrice ? null : price, note: note.trim() || null } };
}

export const reviewError = (error, fallback) => error?.response?.data?.message || fallback;
export const dayText = value => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
