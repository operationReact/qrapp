// Works out who gets what from a dish's price. Menu prices include GST; the platform fee and revenue share
// are taken on the price before GST, and the gateway fee on the full amount paid, exactly as settlements do.
const amount = value => (value === null || value === undefined || String(value).trim() === "" ? null : Number(value));
const usable = value => value !== null && Number.isFinite(value) && value >= 0;
const paise = value => Math.round((value + Number.EPSILON) * 100) / 100;
const share = (value, percent) => paise(value * Number(percent || 0) / 100);

export const VENDOR = "OPERATOR_MANAGED", OWN = "SELF_OPERATED";
/** Our share is in every price: at another operator's food court, and where Bro & Bro is the operator itself. */
export const isVendor = terms => terms?.operatingModel === VENDOR || terms?.operatingModel === OWN;
/** Bro & Bro, the default operator, runs this one, so nobody else is paid. */
export const isOurs = terms => terms?.operatingModel === OWN;
export const percentText = value => `${Number(Number(value || 0).toFixed(2))}%`;

/** The most Bro & Bro takes of one item, as a % of its price before food GST. */
export const MAX_SHARE = 60;
/** The usual share: the platform fee and the revenue share together. */
export const usualShare = terms => (isVendor(terms) ? Number((Number(terms.platformFee || 0) + Number(terms.revenueShare || 0)).toFixed(2)) : 0);
/** The same location with our share of one item. The platform fee stays, and the revenue share is the rest. Blank is the usual share. ItemPrice.java does the same. */
export function withShare(terms, share) {
  if (!isVendor(terms) || !usable(amount(share))) return terms;
  const all = amount(share), platformFee = Math.min(Number(terms.platformFee || 0), all);
  return { ...terms, platformFee, revenueShare: all - platformFee };
}
/** Our share to save: null when it is the usual one, so that the item goes on following it. */
export const shareToSave = (share, terms) => (!isVendor(terms) || !usable(amount(share)) || amount(share) === usualShare(terms) ? null : Number(amount(share).toFixed(2)));
export const shareProblem = share => (usable(amount(share)) && amount(share) > MAX_SHARE ? `Bro & Bro's share can be up to ${MAX_SHARE}%.` : null);

/** Every rupee of one price. `left` is what the charges leave; `profit` is null until the cost is known.
 *  An operator is always paid the cost plus the approved profit (`promised`, a % of the cost). `extra` is what a price above or
 *  below that leaves over, and it is Bro & Bro's: negative when we make up the difference. */
export function splitPrice(price, cost, gstRate, terms, promised) {
  const paid = amount(price), food = amount(cost);
  if (!terms || !usable(paid) || paid === 0) return null;
  const vendor = isVendor(terms), beforeGst = paise(paid / (1 + Number(gstRate || 0) / 100));
  const gst = paise(paid - beforeGst);
  const platformFee = vendor ? share(beforeGst, terms.platformFee) : 0, revenueShare = vendor ? share(beforeGst, terms.revenueShare) : 0;
  const fees = paise(platformFee + revenueShare), feesTax = share(fees, terms.commissionTax);
  const gatewayFee = share(paid, terms.gatewayFee), gatewayTax = share(gatewayFee, terms.gatewayTax), gateway = paise(gatewayFee + gatewayTax);
  const left = paise(beforeGst - fees - feesTax - gateway);
  const agreed = vendor && usable(food) && food > 0 && usable(amount(promised)) ? paise(food * amount(promised) / 100) : null;
  const profit = agreed ?? (usable(food) ? paise(left - food) : null), extra = agreed === null ? 0 : paise(left - food - agreed);
  return { paid, gst, platformFee, revenueShare, fees, feesTax, gatewayFee, gatewayTax, gateway, left, cost: usable(food) ? food : null, profit, extra, broEarns: vendor ? paise(fees + extra) : profit };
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
export function lowestPrice(cost, profitPercent, gstRate, terms) {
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

/** The nearest price ending in 0, 5 or 9, the higher one if two are as near. Never below `floor`. */
export function neatPrice(price, floor = 1) {
  const neat = value => [0, 5, 9].includes(value % 10);
  for (let away = 0; ; away++) {
    if (neat(price + away)) return price + away;
    if (price - away >= Math.max(1, floor) && neat(price - away)) return price - away;
  }
}

/** The selling price for a cost and profit: what they need, made neat. It can be up to ₹2 under, but never a loss. ItemPrice.java does the same sum. */
export function autoPrice(cost, profitPercent, gstRate, terms) {
  const exact = lowestPrice(cost, profitPercent, gstRate, terms);
  return exact === null ? null : neatPrice(exact, lowestPrice(cost, 0, gstRate, terms));
}

/** The profit % that a price really gives, ready for the form. Blank until there is a price to work it out from. */
function actualProfit(form, gstRate, terms) {
  if (!terms || !(amount(form.estimatedCost) > 0)) return form.targetProfit;
  const percent = profitAfterCharges(form.price, form.estimatedCost, gstRate, terms)?.percent;
  return percent == null ? "" : String(percent);
}

/** One edit to the price form. Setting a profit % moves the price. The operator's profit % only changes when it is typed. Our share of an item moves the price too. */
export function pricingChange(form, key, value, gstRate, usual) {
  const next = { ...form, [key]: value }, terms = withShare(usual, next.share);
  if (key === "price") next.autoPrice = false;
  if (key === "targetProfit" || key === "share") next.autoPrice = String(next.targetProfit).trim() !== "";
  if (next.autoPrice) {
    const price = autoPrice(next.estimatedCost, next.targetProfit, gstRate, terms);
    if (price !== null) next.price = String(price);
  } else if (key !== "targetProfit" && !(isVendor(terms) && usable(amount(next.targetProfit)))) next.targetProfit = actualProfit(next, gstRate, terms);
  return next;
}

/** A saved dish is on auto pricing if its price is still what its cost and profit work out to. If not, the profit shown is what its price gives. */
export function savedPricing(item, saved, usual) {
  const terms = withShare(usual, saved?.sharePercent), own = saved?.sharePercent == null ? {} : { share: String(Number(saved.sharePercent)) };
  const targetProfit = saved?.targetProfitPercent == null ? "" : String(Number(saved.targetProfitPercent));
  const price = autoPrice(item?.estimatedCost, targetProfit, saved?.gstRate, terms);
  if (price !== null && (price === Number(item?.price) || isVendor(terms))) return { targetProfit, autoPrice: price === Number(item?.price), ...own };
  return { targetProfit: actualProfit({ price: item?.price, estimatedCost: item?.estimatedCost, targetProfit }, saved?.gstRate, terms), autoPrice: false, ...own };
}

/** The profit % to save. A loss, or a profit past what can be stored, is not a target, so nothing is kept for it. */
export function profitToSave(targetProfit) {
  const percent = amount(targetProfit);
  return usable(percent) && percent <= 1000 ? percent : null;
}

/** Profit compared with what the dish costs to make, the same way the owner types it. Null when there is no cost to compare with. */
export const profitOnCost = (profit, cost) => (Number(cost) > 0 && Number.isFinite(profit) ? Math.round(profit / Number(cost) * 100) : null);

/** Profit after all charges as { amount, percent } of the cost, or null until price and cost are known. */
export function profitAfterCharges(price, cost, gstRate, terms, promised) {
  const split = splitPrice(price, cost, gstRate, terms, promised);
  return split?.profit == null ? null : { amount: split.profit, percent: profitOnCost(split.profit, split.cost) };
}

/** "₹25 profit, 50% of cost" or "₹5 loss", for a small label. */
export function profitWords(profit) {
  if (!profit) return null;
  const rupees = `₹${Math.round(Math.abs(profit.amount))}`;
  return profit.amount < 0 ? `${rupees} loss` : `${rupees} profit${profit.percent === null ? "" : `, ${profit.percent}% of cost`}`;
}

/** What an operator is paid for one item: the cost and the profit on it. */
export const operatorPaid = (cost, profitPercent) => (usable(amount(cost)) && usable(amount(profitPercent)) ? paise(amount(cost) + amount(cost) * amount(profitPercent) / 100) : null);
/** The lowest price at which Bro & Bro doesn't pay from its own pocket, after paying the operator, GST and the payment fee. */
export const lowestForBro = (cost, profitPercent, gstRate, terms) => lowestPrice(cost, profitPercent, gstRate, { ...terms, platformFee: 0, revenueShare: 0 });

const SUMMED = ["sales", "gst", "gateway", "platformFee", "revenueShare", "commissionTax", "packedSales", "packedGst", "foodCost", "ownProducts", "vendorReceives", "vendorProfit", "broEarns", "orders", "quantity", "quantityWithoutCost"];
/** Totals of earnings rows, for one kind of location or for all of them. */
export function addUp(rows) {
  const total = Object.fromEntries(SUMMED.map(key => [key, paise(rows.reduce((sum, row) => sum + Number(row[key] || 0), 0))]));
  return { ...total, gatewayEstimated: rows.some(row => row.gatewayEstimated) };
}

/** At operators' food courts: what is left with us beyond our two fees, once the approved payout is paid. */
export const overFees = operated => paise(operated.broEarns - operated.platformFee - operated.revenueShare);
