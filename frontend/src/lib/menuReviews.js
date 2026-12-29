import { autoPrice, operatorPaid, profitToSave } from "./itemPricing.js";

/** Each item's own status, in our words and in the operator's. */
export const ITEM_STATUS = {
  WAITING: { ours: "To decide", theirs: "With Bro & Bro" },
  ASKED: { ours: "Waiting for operator", theirs: "Needs your answer" },
  APPROVED: { ours: "Approved", theirs: "Approved" },
  REJECTED: { ours: "Rejected", theirs: "Not approved" },
};
export const isOpen = item => item.status === "WAITING" || item.status === "ASKED";
/** What a sheet still needs, from its counts. */
export const sheetStatus = sheet => (sheet.waiting > 0 ? "WAITING" : sheet.asked > 0 ? "ASKED" : sheet.approved > 0 ? "APPROVED" : "REJECTED");

const text = value => (value === null || value === undefined ? "" : String(Number(value)));
const things = (count, words) => `${count} ${words}`;
export const sheetSummary = sheet => [[sheet.waiting, "to decide"], [sheet.asked, "with the operator"], [sheet.approved, "approved"], [sheet.rejected, "rejected"]].filter(([count]) => count > 0).map(([count, words]) => things(count, words)).join(", ");
export const money = value => { const sum = Number(Number(value).toFixed(2)); return `₹${sum.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(sum) ? 0 : 2 })}`; };
export { operatorPaid };

export const priceOf = (item, terms) => (item.sellingPrice == null ? autoPrice(item.cost, item.profitPercent, item.gstRate, terms) : Number(item.sellingPrice));

/** The item as the pricing dial wants it, from the operator's own numbers. */
export function pricingForm(item, terms) {
  return { price: text(priceOf(item, terms)), estimatedCost: text(item.cost), targetProfit: text(item.profitPercent), autoPrice: item.sellingPrice == null };
}
/** Did we move one of the two numbers that are the operator's? Then they have to agree first. */
export const movedNumbers = (form, item) => Number(form.estimatedCost) !== Number(item.cost) || form.targetProfit === "" || Number(form.targetProfit) !== Number(item.profitPercent);

/** A cost and a profit as typed, or `problem` in words. */
export function readNumbers(cost, profit) {
  const percent = profitToSave(profit);
  if (!(Number(cost) > 0) || Number(cost) > 100000) return { problem: "Enter what it costs to make, from ₹0.01 to ₹1,00,000." };
  if (percent === null) return { problem: "Enter a profit from 0 to 1000%." };
  return { numbers: { cost: Number(cost), profitPercent: percent } };
}

export const reviewError = (error, fallback) => error?.response?.data?.message || fallback;
export const dayText = value => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
