// Bro & Bro's own products at an operator's food court: how the profit on one pack is split. The server does the same sum (operator_product_share in V222).
const paise = value => Math.round((value + Number.EPSILON) * 100) / 100;
/** `gstRate` null means none was chosen, which is billed at 5%. Returns { price, gst, cost, profit, operator, ours }, or null until the price and cost are known. */
export function shareSplit(mrp, cost, percent, gstRate) {
  const price = Number(mrp), paid = Number(cost), share = String(percent ?? "").trim() === "" ? null : Number(percent);
  if (!(price > 0) || !(paid > 0)) return null;
  const net = paise(price / (1 + (gstRate == null ? 5 : Number(gstRate)) / 100)), profit = paise(net - paid), operator = share == null || !shareOk(percent) ? null : paise(Math.max(0, profit) * share / 100);
  return { price, gst: paise(price - net), cost: paid, profit, operator, ours: operator == null ? null : paise(profit - operator) };
}
export const shareOk = percent => { const text = String(percent ?? "").trim(); return /^\d{1,3}(\.\d{1,2})?$/.test(text) && Number(text) <= 100; };
/** A product's own GST rate, from the price the server already split. */
export const rateOf = product => (product.taxProfileId == null || !(Number(product.taxableAmount) > 0) ? null : (Number(product.mrp) / Number(product.taxableAmount) - 1) * 100);
