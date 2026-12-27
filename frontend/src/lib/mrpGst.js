// GST and revenue share on packed (MRP) products, worked out exactly as the server does at settlement.
// One rule: whoever's name is on the supplier's bill owns the stock, claims its GST and pays the GST on the sale.
export const paise = value => Math.round((value + Number.EPSILON) * 100) / 100;
const percentOf = (value, rate) => paise(value * Number(rate || 0) / 100);
export const rateText = rate => `${Number(rate)}%`;
/** Money with paise always shown, because these figures are checked against bills. */
export const exact = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(Number(value || 0));

/** Takes the GST out of a price that includes it. */
export function withoutGst(price, rate) {
  const sales = paise(Number(price) / (1 + Number(rate || 0) / 100));
  return { sales, gst: paise(Number(price) - sales) };
}

export const OWN = "OWN", OPERATOR = "OPERATOR", COMPANY = "COMPANY";
export const sellerOf = location => (location.operatingModel === "OPERATOR_MANAGED" ? location.mrpSeller : location.operatingModel === "SELF_OPERATED" ? OWN : null);

/**
 * Follows one batch from the supplier's bill to everyone's pocket. Every line says how it was worked out.
 * rates: { share, commissionTax, tcsPercent, gatewayFee, gatewayTax }
 */
export function followSale({ quantity, mrp, buyPrice, gstRate }, seller, rates, operator = "the operator") {
  const count = Number(quantity), collected = paise(count * Number(mrp)), paid = paise(count * Number(buyPrice));
  if (!(count > 0) || !(collected > 0) || !(paid >= 0) || !seller) return null;
  const { sales, gst } = withoutGst(collected, gstRate), bought = withoutGst(paid, gstRate);
  const gateway = paise(percentOf(collected, rates.gatewayFee) + percentOf(percentOf(collected, rates.gatewayFee), rates.gatewayTax));
  const share = seller === OWN ? 0 : percentOf(sales, rates.share);
  const shareTax = seller === OPERATOR ? percentOf(share, rates.commissionTax) : 0, tcs = seller === OPERATOR ? percentOf(sales, rates.tcsPercent) : 0;
  const line = (name, how, amount) => ({ name, how, amount });
  const gstLines = [
    line("GST inside the sales", `${exact(collected)} − (${exact(collected)} ÷ ${(1 + Number(gstRate) / 100).toFixed(2)})`, gst),
    line("GST already paid on the bill", `${exact(paid)} − (${exact(paid)} ÷ ${(1 + Number(gstRate) / 100).toFixed(2)})`, -bought.gst),
  ];
  const gstToPay = paise(gst - bought.gst), base = { collected, sales, gst, bought, gateway, share, shareTax, tcs, gstLines, gstToPay };
  const fee = line("Payment company fee", `${rateText(rates.gatewayFee)} of ${exact(collected)}, plus ${rateText(rates.gatewayTax)} GST on it`, -gateway);
  if (seller === OPERATOR) {
    const payout = paise(collected - share - shareTax - tcs - gateway);
    return { ...base, payout, companyEarns: share,
      settlement: [
        line("Customers paid", `${count} × ${exact(mrp)}`, collected),
        line("Our share", `${rateText(rates.share)} of ${exact(sales)}, the price without GST`, -share),
        line("GST on our share", `${rateText(rates.commissionTax)} of ${exact(share)}`, -shareTax),
        line("TCS", `${rateText(rates.tcsPercent)} of ${exact(sales)}`, -tcs), fee,
      ],
      settlementName: `You pay ${operator}`, settlementTotal: payout, gstOwner: operator, companyGst: shareTax };
  }
  const profit = paise(sales - bought.sales - gateway - share);
  return { ...base, payout: share, companyEarns: profit,
    settlement: [
      line("Sales without GST", `${exact(collected)} ÷ ${(1 + Number(gstRate) / 100).toFixed(2)}`, sales),
      line("Cost without GST", `${exact(paid)} ÷ ${(1 + Number(gstRate) / 100).toFixed(2)}`, -bought.sales), fee,
      ...(seller === COMPANY ? [line(`Fee to ${operator}`, `${rateText(rates.share)} of ${exact(sales)}`, -share)] : []),
    ],
    settlementName: "Bro & Bro's profit", settlementTotal: profit, gstOwner: "Bro & Bro", companyGst: gstToPay };
}

// What packed products usually are. Only a starting point: the supplier's bill has the last word.
const KINDS = [
  { key: "fizzy", name: "Cool drinks and energy drinks", rate: 40, hsn: "2202", words: /\b(cola|coke|coca|pepsi|thums|sprite|fanta|limca|mirinda|7 ?up|mountain dew|fizz|campa|sting|red ?bull|monster|energy drink|ginger ale|tonic water)\b/ },
  { key: "water", name: "Packaged water", rate: 5, hsn: "2201", words: /\b(water|bisleri|kinley|aquafina|bailley|himalayan)\b/ },
  { key: "juice", name: "Juice and fruit drinks", rate: 5, hsn: "2202", words: /\b(juice|maaza|frooti|slice|tropicana|paper ?boat|real fruit|b natural|mango drink)\b/ },
  { key: "biscuit", name: "Biscuits and cookies", rate: 5, hsn: "1905", words: /\b(biscuits?|cookies?|oreo|good ?day|parle|marie|bourbon|dark fantasy|hide (?:&|and) seek|unibic|jim ?jam)\b/ },
  { key: "chocolate", name: "Chocolates", rate: 5, hsn: "1806", words: /\b(chocolates?|dairy milk|kit ?kat|5 ?star|perk|munch|snickers|gems|ferrero|galaxy)\b/ },
  { key: "ice", name: "Ice cream", rate: 5, hsn: "2105", words: /\b(ice ?creams?|cornetto|kulfi|kwality|vadilal|havmor)\b/ },
  { key: "snack", name: "Chips and namkeen", rate: 5, hsn: "2106", words: /\b(namkeen|kurkure|bhujia|mixture|haldiram'?s?|bingo|sev|moong dal|lay'?s|chips|wafers)\b/ },
];
export function kindOf(product) {
  const said = words => [product.name, product.brand].filter(Boolean).join(" ").toLowerCase().match(words);
  const category = String(product.categoryName || "").toLowerCase();
  return KINDS.find(kind => said(kind.words)) || KINDS.find(kind => category.match(kind.words)) || (/cool ?drink|soft ?drink/.test(category) ? KINDS[0] : null);
}
/** Products still to do, grouped by what they look like, so one tap can settle a whole shelf. */
export function toDo(products) {
  const groups = new Map();
  for (const product of products.filter(p => p.missing)) {
    const kind = kindOf(product), key = kind?.key || "other";
    if (!groups.has(key)) groups.set(key, { key, kind, products: [] });
    groups.get(key).products.push(product);
  }
  return [...KINDS.map(kind => kind.key), "other"].map(key => groups.get(key)).filter(Boolean);
}

export const cleanHsn = text => String(text || "").replace(/\s/g, "");
export const hsnOk = text => /^\d{4}(\d{2}){0,2}$/.test(cleanHsn(text));
export const cleanGstin = text => String(text || "").replace(/\s/g, "").toUpperCase();
export const gstinOk = text => /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(cleanGstin(text));
export const percentOk = text => String(text).trim() !== "" && /^\d{1,3}(\.\d{1,2})?$/.test(String(text).trim()) && Number(text) <= 100;

const ERRORS = {
  operator_gstin_required: "Add the operator's GST number first. Without one, Bro & Bro has to buy the stock.",
  configuration_changed_refresh: "Someone changed this location. Close it and open it again.",
  choose_operating_model_first: "First choose who runs this location, in Food Court Operators.",
  invalid_gstin: "That GST number isn't right. It has 15 letters and numbers.",
  operator_address_required: "Enter the operator's address. It is printed on their bills.",
  invalid_hsn: "HSN has 4, 6 or 8 digits.",
  invalid_mrp_terms: "Enter a share between 0 and 100.",
};
export const mrpGstError = error => ERRORS[error?.response?.data?.message] || (error && !error.response ? "No connection. Please try again." : "That didn't save. Please try again.");

// Stock from a bill
const WORDS = text => String(text || "").toLowerCase().match(/[a-z]+|\d+/g) || [];
/** The product a bill line most likely is: most of the product's words must be on the line. */
export function matchProduct(item, products) {
  const line = new Set(WORDS(item.name));
  let best = null, top = 0;
  for (const product of products) {
    const words = [...new Set(WORDS([product.name, product.variantIdentity !== "DEFAULT" && product.variantIdentity].filter(Boolean).join(" ")))];
    const score = words.length ? words.filter(word => line.has(word)).length / words.length : 0;
    if (score > top || (score === top && best && words.length > WORDS(best.name).length)) { best = product; top = score; }
  }
  return top >= 0.6 ? best : null;
}
const isPiece = unit => !unit || /^(pc|pcs|piece|bottle|btl|can|packet|pack|nos?|each|unit)$/i.test(unit);
/** Each bill line ready to go on the shelf. The cost leaves out GST that is claimed back, and includes GST that isn't. */
export function stockLines(bill, products) {
  const items = (bill.items || []).filter(item => item.name?.trim()), total = Number(bill.amount), tax = Number(bill.tax || 0);
  const sum = items.reduce((all, item) => all + Number(item.amount || 0), 0), cost = bill.credit ? total - tax : total;
  return items.map(item => {
    const product = matchProduct(item, products), pieces = Number(item.quantity), whole = Number.isInteger(pieces) && pieces > 0 && isPiece(item.unit);
    return { name: item.name, unit: item.unit, billed: item.quantity, productId: product ? String(product.id) : "", quantity: whole ? String(pieces) : "", lineCost: sum > 0 ? Number(item.amount || 0) / sum * cost : 0 };
  });
}
export const costEach = line => (Number(line.quantity) > 0 && line.lineCost > 0 ? paise(line.lineCost / Number(line.quantity)) : null);
