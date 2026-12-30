import { autoPrice, operatorPaid, profitToSave, withShare } from "./itemPricing.js";

/** Each item's own status, in our words and in the operator's. */
export const ITEM_STATUS = {
  WAITING: { ours: "To decide", theirs: "Being checked" },
  ASKED: { ours: "Asked", theirs: "Needs your answer" },
  APPROVED: { ours: "Approved", theirs: "Approved" },
  REJECTED: { ours: "Rejected", theirs: "Not approved" },
};
/** An approved item is "On the menu" as long as it's still there. */
export const statusText = (item, theirs) => (item.status === "APPROVED" && onMenu(item) ? "On the menu" : ITEM_STATUS[item.status][theirs ? "theirs" : "ours"]);
export const onMenu = item => Boolean(item.onMenu ?? item.priceNow != null);
export const isOpen = item => item.status === "WAITING" || item.status === "ASKED";
/** What a sheet still needs, from its counts. */
export const sheetStatus = sheet => (sheet.waiting > 0 ? "WAITING" : sheet.asked > 0 ? "ASKED" : sheet.approved > 0 ? "APPROVED" : "REJECTED");
/** Only the chosen location's sheets. No location means all of them. */
export const reviewsAt = (sheets, locationId) => (locationId == null ? sheets : sheets.filter(sheet => String(sheet.locationId) === String(locationId)));
export const toDecide = sheets => sheets.reduce((sum, sheet) => sum + Number(sheet.waiting), 0);

const text = value => (value === null || value === undefined ? "" : String(Number(value)));
const things = (count, words) => `${count} ${words}`;
export const sheetSummary = sheet => [[sheet.waiting, "to decide"], [sheet.asked, "waiting for a reply"], [sheet.approved, "approved"], [sheet.rejected, "rejected"]].filter(([count]) => count > 0).map(([count, words]) => things(count, words)).join(", ");
export const money = value => { const sum = Number(Number(value).toFixed(2)); return `₹${sum.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(sum) ? 0 : 2 })}`; };
export { operatorPaid };

export const priceOf = (item, terms) => (item.sellingPrice == null ? autoPrice(item.cost, item.profitPercent, item.gstRate, withShare(terms, item.sharePercent)) : Number(item.sellingPrice));

/** The item as the pricing dial wants it, from the operator's own numbers. */
export function pricingForm(item, terms) {
  return { price: text(priceOf(item, terms)), estimatedCost: text(item.cost), targetProfit: text(item.profitPercent), autoPrice: item.sellingPrice == null, ...(item.sharePercent != null && { share: text(item.sharePercent) }) };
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

/** What deleting these items does, in words. `them` is the other side. */
export function deleteWords(items, them) {
  const live = items.filter(item => item.status === "APPROVED" && onMenu(item)).length, changes = items.filter(item => isOpen(item) && onMenu(item)).length, one = items.length === 1;
  const both = `${one ? "It's" : "They're"} removed for you and for ${them}.`;
  if (one) return { title: `Delete ${items[0].name}?`, text: live ? `${both} It also comes off the menu, so customers can't order it. Past orders and bills stay.` : changes ? "Only this request is deleted. The item stays on sale with its approved numbers." : both };
  return { title: `Delete ${items.length} items?`, text: [both, live && `${live === items.length ? "They also come" : live === 1 ? "1 of them also comes" : `${live} of them also come`} off the menu. Past orders and bills stay.`, changes && "An item that's on sale already keeps its approved numbers when only its request is deleted."].filter(Boolean).join(" ") };
}
/** Where a slider ends: room to go well past the number it starts from. */
export const sliderEnd = (value, least) => Math.max(least, Math.ceil((Number(value) || 0) * 2 / 50) * 50);

export const reviewError = (error, fallback) => error?.response?.data?.message || fallback;
export const dayText = value => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** The cost and profit an item starts from in the sheet of a whole menu, with what was typed on top. */
export const askNumbers = (item, profitPercent, edit) => ({ cost: text(item.estimatedCost), profit: text(profitPercent), ...edit });
/** Rows to send for approval: only items whose numbers really changed. `wrong` were changed but can't be sent yet. */
export function askRows(items, profitOf, edits) {
  const rows = [], wrong = [], sameAs = (typed, saved) => (String(typed).trim() === "" ? null : Number(typed)) === (saved === "" ? null : Number(saved));
  for (const item of items) {
    if (!edits[item.id]) continue;
    const from = askNumbers(item, profitOf(item.id)), now = { ...from, ...edits[item.id] };
    if (sameAs(now.cost, from.cost) && sameAs(now.profit, from.profit)) continue;
    const { numbers } = readNumbers(now.cost, now.profit);
    if (numbers) rows.push({ name: item.name, categoryName: item.category?.name, ...numbers }); else wrong.push(item.id);
  }
  return { rows, wrong };
}
