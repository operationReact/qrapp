import { lowestPrice, neatPrice } from "./itemPricing.js";

// Who gets what from one of Bro & Bro's own products. ExclusivePrice.java does the same sum.
const paise = value => Math.round((value + Number.EPSILON) * 100) / 100;
const typed = value => (value === null || value === undefined || String(value).trim() === "" ? null : Number(value));
const own = terms => ({ gatewayFee: terms.gatewayFee, gatewayTax: terms.gatewayTax, commissionTax: 0 });

/** The price that covers GST, the payment charge, the cost and the profit wanted. It ends in 0, 5 or 9 and is never above the printed price. */
export function suggestedPrice(cost, profitPercent, gstRate, printed, terms) {
  const exact = lowestPrice(cost, profitPercent, gstRate, own(terms));
  if (exact === null) return null;
  const price = neatPrice(exact, lowestPrice(cost, 0, gstRate, own(terms)));
  return typed(printed) > 0 ? Math.min(price, typed(printed)) : price;
}

/** Every rupee of one sale, or null until the price and cost are known. `operator` is null when nobody decided the share. */
export function splitSale(price, cost, gstRate, sharePercent, terms) {
  const paid = typed(price), bought = typed(cost), share = typed(sharePercent);
  if (!(paid > 0) || !(bought > 0)) return null;
  const net = paise(paid / (1 + Number(gstRate) / 100)), profit = paise(net - bought), fee = paise(paid * Number(terms.gatewayFee) / 100);
  const gateway = paise(fee + paise(fee * Number(terms.gatewayTax) / 100)), operator = share === null || !(share >= 0) ? null : paise(Math.max(0, profit) * share / 100);
  return { price: paid, cost: bought, gst: paise(paid - net), gateway, profit, operator, ours: paise(profit - gateway - (operator ?? 0)) };
}

/** The parts of a sale as the split bar and its legend show them. */
export const saleParts = split => [
  { key: "cost", name: "Supplier", value: split.cost }, { key: "gst", name: "GST", value: split.gst }, { key: "gateway", name: "Payment charge", value: split.gateway },
  { key: "operator", name: "Operator", value: split.operator ?? 0 }, { key: "ours", name: "Bro & Bro", value: split.ours },
].filter(part => part.value !== 0 || part.key === "ours");

/** What needs someone: these are also the filters of the page. */
export const NEEDS = {
  share: { label: "need the operator's share", one: "needs the operator's share", test: (item, menu) => menu.operatorRun && item.sharePercent == null },
  price: { label: "prices to update", one: "price to update", test: item => item.suggested != null && Number(item.price) < Number(item.suggested) },
  out: { label: "out of stock", one: "out of stock", test: item => Number(item.stock) <= 0 },
  low: { label: "running low", one: "running low", test: item => Number(item.stock) > 0 && Number(item.stock) <= Number(item.lowStockAt) },
  hidden: { label: "hidden from customers", one: "hidden from customers", test: item => !item.visible },
};
export const shown = menu => menu.items.filter(item => !item.removed);
export const needsOf = menu => Object.entries(NEEDS).map(([key, need]) => { const count = shown(menu).filter(item => need.test(item, menu)).length; return { key, count, label: count === 1 ? need.one : need.label }; }).filter(need => need.count);

export function filterItems(menu, { search = "", brand = "", need = "" }) {
  const words = search.trim().toLowerCase();
  return menu.items.filter(item => (need === "removed" ? item.removed : !item.removed && (!need || NEEDS[need].test(item, menu)))
    && (!brand || (item.brand || "") === brand) && (!words || [item.name, item.brand, item.supplierName, item.category, item.pack].some(text => text?.toLowerCase().includes(words))));
}
/** Each brand with how many items it has, the biggest first. */
export function brandsOf(menu) {
  const counts = new Map();
  shown(menu).forEach(item => { if (item.brand) counts.set(item.brand, (counts.get(item.brand) || 0) + 1); });
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export const itemForm = (item, supplierId) => ({
  name: item?.name || "", brand: item?.brand || "", pack: item?.pack || "", category: item?.category || "", description: item?.description || "", isVeg: item?.isVeg !== false,
  supplierId: String(item?.supplierId ?? supplierId ?? ""), cost: Number(item?.cost) > 0 ? String(Number(item.cost)) : "", profitPercent: item?.profitPercent == null ? "" : String(Number(item.profitPercent)),
  // A price that isn't the one worked out was typed by someone, and stays.
  price: item && Number(item.price) !== Number(item.suggested) ? String(Number(item.price)) : "", printedMrp: item?.printedMrp == null ? "" : String(Number(item.printedMrp)),
  sharePercent: item?.sharePercent == null ? "" : String(Number(item.sharePercent)), gstRate: String(Number(item?.gstRate ?? 5)), hsn: item?.hsn || "", visible: item ? Boolean(item.visible) : true, lowStockAt: String(item?.lowStockAt ?? 5), openingStock: "",
});
export const itemBody = (form, productId) => ({
  productId: productId ?? null, name: form.name, brand: form.brand, pack: form.pack, category: form.category, description: form.description, isVeg: form.isVeg, supplierId: typed(form.supplierId), cost: typed(form.cost), profitPercent: typed(form.profitPercent),
  price: typed(form.price), printedMrp: typed(form.printedMrp), sharePercent: typed(form.sharePercent), gstRate: Number(form.gstRate), hsn: form.hsn, visible: form.visible, lowStockAt: typed(form.lowStockAt) ?? 5, openingStock: productId ? null : typed(form.openingStock) ?? 0,
});
/** The first thing to correct, as { field, message }, or null. */
export function itemProblem(form, operatorRun, terms) {
  const percent = (value, max) => typed(value) !== null && typed(value) >= 0 && typed(value) <= max && !(typed(value) > 0 && typed(value) < 1);
  if (!form.name.trim()) return { field: "name", message: "Enter the item's name." };
  if (!form.category.trim()) return { field: "category", message: "Choose or type a category." };
  if (!(typed(form.cost) > 0)) return { field: "cost", message: "Enter what one costs you." };
  if (!percent(form.profitPercent, 1000)) return { field: "profitPercent", message: "Enter the profit you want. For 50%, type 50." };
  if (typed(form.sharePercent) !== null && !percent(form.sharePercent, 100)) return { field: "sharePercent", message: "Enter a share from 0 to 100%." };
  if (operatorRun && form.visible && typed(form.sharePercent) === null) return { field: "sharePercent", message: "Decide the operator's share before customers see it. It can be 0%." };
  if (typed(form.price) !== null && !(typed(form.price) > 0)) return { field: "price", message: "Check the selling price." };
  if (typed(form.printedMrp) !== null && typed(form.price) > typed(form.printedMrp)) return { field: "price", message: `It can't be above the ₹${typed(form.printedMrp)} printed on the pack.` };
  if (form.hsn.trim() && !/^\d{4}(\d{2}){0,2}$/.test(form.hsn.replace(/\s/g, ""))) return { field: "hsn", message: "HSN has 4, 6 or 8 digits." };
  if (suggestedPrice(form.cost, form.profitPercent, form.gstRate, form.printedMrp, terms) === null) return { field: "cost", message: "No price can cover this." };
  return null;
}

/** "Overdue", "Due today", "Due in 5 days" or "". Both days are YYYY-MM-DD. */
export function dueText(due, today) {
  if (!due) return "";
  const days = Math.round((Date.parse(due) - Date.parse(today)) / 864e5);
  return days < 0 ? `Overdue by ${-days} ${days === -1 ? "day" : "days"}` : days === 0 ? "Due today" : `Due in ${days} ${days === 1 ? "day" : "days"}`;
}
/** Opens the phone's own UPI app with everything filled in. The person still checks and pays there. */
export const upiLink = (supplier, amount) => `upi://pay?pa=${encodeURIComponent(supplier.upiId)}&pn=${encodeURIComponent(supplier.name)}&am=${Number(amount).toFixed(2)}&cu=INR`;
