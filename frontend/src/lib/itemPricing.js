// Works out who gets what from a dish's price. Menu prices include GST; the platform fee and revenue share
// are taken on the price before GST, and the gateway fee on the full amount paid, exactly as settlements do.
const amount = value => (value === null || value === undefined || String(value).trim() === "" ? null : Number(value));
const usable = value => value !== null && Number.isFinite(value) && value >= 0;
const paise = value => Math.round((value + Number.EPSILON) * 100) / 100;
const share = (value, percent) => paise(value * Number(percent || 0) / 100);

export const VENDOR = "OPERATOR_MANAGED", OWN = "SELF_OPERATED";
export const isVendor = terms => terms?.operatingModel === VENDOR;
export const percentText = value => `${Number(Number(value || 0).toFixed(2))}%`;

/** Every rupee of one price. `left` is what stays with whoever runs the counter; `profit` is null until the cost is known. */
export function splitPrice(price, cost, gstRate, terms) {
  const paid = amount(price), food = amount(cost);
  if (!terms || !usable(paid) || paid === 0) return null;
  const vendor = isVendor(terms), beforeGst = paise(paid / (1 + Number(gstRate || 0) / 100));
  const gst = paise(paid - beforeGst);
  const platformFee = vendor ? share(beforeGst, terms.platformFee) : 0, revenueShare = vendor ? share(beforeGst, terms.revenueShare) : 0;
  const fees = paise(platformFee + revenueShare), feesTax = share(fees, terms.commissionTax);
  const gatewayFee = share(paid, terms.gatewayFee), gatewayTax = share(gatewayFee, terms.gatewayTax), gateway = paise(gatewayFee + gatewayTax);
  const left = paise(beforeGst - fees - feesTax - gateway);
  const profit = usable(food) ? paise(left - food) : null;
  return { paid, gst, platformFee, revenueShare, fees, feesTax, gatewayFee, gatewayTax, gateway, left, cost: usable(food) ? food : null, profit, broEarns: vendor ? fees : profit };
}

/** Each Bro & Bro fee with its own GST, in rupees and as a % of the price before food GST. The GST adds up to `feesTax`. */
export function feeLines(split, terms) {
  const taxOf = rate => Number(rate) * Number(terms.commissionTax || 0) / 100, platformTax = share(split.platformFee, terms.commissionTax);
  const lines = [
    { name: "Platform fee", note: "for the software", fee: split.platformFee, rate: Number(terms.platformFee), tax: platformTax, taxRate: taxOf(terms.platformFee) },
    { name: "Revenue share", note: "from sales", fee: split.revenueShare, rate: Number(terms.revenueShare), tax: paise(split.feesTax - platformTax), taxRate: taxOf(terms.revenueShare) },
  ];
  return { lines, total: { fee: split.fees, rate: lines[0].rate + lines[1].rate, tax: split.feesTax, taxRate: lines[0].taxRate + lines[1].taxRate } };
}

/** The lowest whole-rupee price that leaves `cost` plus `profitPercent` of it after every charge, or null if none can. */
export function autoPrice(cost, profitPercent, gstRate, terms) {
  const food = amount(cost), percent = amount(profitPercent);
  if (!terms || !usable(food) || food === 0 || !usable(percent)) return null;
  const fees = isVendor(terms) ? (Number(terms.platformFee) + Number(terms.revenueShare)) / 100 * (1 + Number(terms.commissionTax || 0) / 100) : 0;
  const kept = (1 - fees) / (1 + Number(gstRate || 0) / 100) - Number(terms.gatewayFee) / 100 * (1 + Number(terms.gatewayTax) / 100);
  if (kept <= 0.01) return null;
  const wanted = paise(food * (1 + percent / 100));
  let price = Math.max(1, Math.ceil(wanted / kept - 0.02));
  while (splitPrice(price, food, gstRate, terms).left < wanted) price += 1;
  return price;
}

/** One edit to the price form. Setting a profit % turns auto pricing on; typing a price turns it off. */
export function pricingChange(form, key, value, gstRate, terms) {
  const next = { ...form, [key]: value };
  if (key === "price") next.autoPrice = false;
  if (key === "targetProfit") next.autoPrice = String(value).trim() !== "";
  if (next.autoPrice) {
    const price = autoPrice(next.estimatedCost, next.targetProfit, gstRate, terms);
    if (price !== null) next.price = String(price);
  }
  return next;
}

/** A saved dish is on auto pricing if its price is still what its cost and profit work out to. */
export function savedPricing(item, saved, terms) {
  const targetProfit = saved?.targetProfitPercent == null ? "" : String(Number(saved.targetProfitPercent));
  const price = autoPrice(item?.estimatedCost, targetProfit, saved?.gstRate, terms);
  return { targetProfit, autoPrice: price !== null && price === Number(item?.price) };
}

/** Profit compared with what the dish costs to make, the same way the owner types it. Null when there is no cost to compare with. */
export const profitOnCost = (profit, cost) => (Number(cost) > 0 && Number.isFinite(profit) ? Math.round(profit / Number(cost) * 100) : null);

/** Profit after all charges as { amount, percent } of the cost, or null until price and cost are known. */
export function profitAfterCharges(price, cost, gstRate, terms) {
  const split = splitPrice(price, cost, gstRate, terms);
  return split?.profit == null ? null : { amount: split.profit, percent: profitOnCost(split.profit, split.cost) };
}

/** "₹25 profit, 50%" or "₹5 loss", for a small label. */
export function profitWords(profit) {
  if (!profit) return null;
  const rupees = `₹${Math.round(Math.abs(profit.amount))}`;
  return profit.amount < 0 ? `${rupees} loss` : `${rupees} profit${profit.percent === null ? "" : `, ${profit.percent}%`}`;
}

const SUMMED = ["sales", "gst", "gateway", "platformFee", "revenueShare", "commissionTax", "foodCost", "vendorReceives", "vendorProfit", "broEarns", "orders", "quantity", "quantityWithoutCost"];
/** Totals of earnings rows, for one kind of location or for all of them. */
export function addUp(rows) {
  const total = Object.fromEntries(SUMMED.map(key => [key, paise(rows.reduce((sum, row) => sum + Number(row[key] || 0), 0))]));
  return { ...total, gatewayEstimated: rows.some(row => row.gatewayEstimated) };
}
