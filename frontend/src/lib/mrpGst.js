// GST on packed (MRP) products. The MRP already includes its GST; these helpers take it out and read it off a supplier's bill.
export const paise = value => Math.round((value + Number.EPSILON) * 100) / 100;
/** Money with paise always shown, because these figures are checked against bills. */
export const exact = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(Number(value || 0));

/** Takes the GST out of a price that includes it. */
export function withoutGst(price, rate) {
  const sales = paise(Number(price) / (1 + Number(rate || 0) / 100));
  return { sales, gst: paise(Number(price) - sales) };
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

const ERRORS = {
  purchase_already_recorded: "This bill is already entered, here or at another location.",
  invoice_total_mismatch: "The items and the other amount don't add up to the bill total.",
  product_not_assigned_to_location: "One of these products isn't sold at this location. Add it under Products first.",
  not_enough_on_shelf: "There aren't that many packs on the shelf without a cost. Untick “already in stock”, or check the number.",
  purchase_already_used: "Some of these packs are already sold or taken out, so this bill can't be undone.",
  purchase_not_available: "This bill was already undone.",
  bill_not_claimable: "This GST can't be claimed: the bill doesn't carry Bro & Bro's GST number and the supplier's.",
  itc_review_not_available: "This was already decided. Refresh to see it.",
  invalid_gstin: "A GST number has 15 letters and numbers. Check it.",
  invalid_hsn: "HSN has 4 to 8 digits.",
  invalid_purchase: "Check the bill date. It can't be in the future.",
  invalid_purchase_line: "Check the number of packs and the expiry date.",
  tax_exceeds_cost: "The GST can't be more than the amount paid.",
  invalid_gst_rate: "Choose the GST rate again.",
  future_effective_date_required: "Choose a start date after today.",
  shares_must_total_100: "The three shares must add up to 100%.",
  terms_date_already_exists: "There is already a rule starting that day.",
  invalid_period: "Choose up to 93 days.",
  invalid_reconciliation_csv_header: "The first row doesn't match the template. Download it again and don't change the headings.",
  invalid_reconciliation_csv: "This file couldn't be read. Check its dates and amounts.",
  invalid_reconciliation_csv_row: "A row has missing or extra columns.",
  invalid_reconciliation_invoice: "A row has a wrong GST number, date, amount or availability.",
  duplicate_reconciliation_invoice: "The same invoice is in the file twice.",
  bill_file_too_large: "This file is over 8 MB. Use a smaller one.",
  ai_not_set_up: "Bill reading isn't set up. Enter the details yourself.",
  unreadable: "This bill couldn't be read. Enter the details yourself.",
};
export function mrpGstError(error) {
  const data = error?.response?.data, code = [data?.message, data?.error, data?.code].find(value => ERRORS[value]);
  if (code) return ERRORS[code];
  if (error?.response?.status === 403) return "You can't do this at this location.";
  return error && !error.response ? "No connection. Please try again." : "That didn't work. Check the details and try again.";
}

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

const near = (a, b) => Math.abs(a - b) <= Math.max(1, b * 0.02);
export const gstInside = (amount, rate) => (rate === "" || rate == null ? "" : String(withoutGst(amount, rate).gst));
/**
 * The lines of a bill the AI has read, each with its own GST rate. Bills print amounts with GST (shops) or without it
 * (distributors); lines are always kept with GST. What no line explains, such as a delivery fee, is `other`.
 */
export function billLines(draft, products) {
  const items = (draft.items || []).filter(item => item.name?.trim()).slice(0, 100), total = Number(draft.total || 0);
  const known = items.map(item => ({ item, product: matchProduct(item, products) }))
    .map(({ item, product }) => ({ item, product, rate: item.gstRate ?? product?.gstRate ?? null }));
  const sum = paise(items.reduce((all, item) => all + Number(item.amount || 0), 0));
  const added = paise(known.reduce((all, { item, rate }) => all + Number(item.amount || 0) * (1 + Number(rate || 0) / 100), 0));
  const without = total > 0 && !near(sum, total) && sum < total && (near(added, total) || (Number(draft.tax) > 0 && near(sum + Number(draft.tax), total)));
  const lines = known.map(({ item, product, rate }) => {
    const gross = item.amount == null ? "" : paise(Number(item.amount) * (without ? 1 + Number(rate || 0) / 100 : 1)), pieces = Number(item.quantity);
    return { description: item.name, productId: product ? String(product.id) : "", quantity: Number.isInteger(pieces) && pieces > 0 ? String(pieces) : "",
      grossCost: gross === "" ? "" : String(gross), gstRate: rate == null ? "" : String(Number(rate)), inputTax: gross === "" ? "" : gstInside(gross, rate), hsn: item.hsn || product?.hsnSac || "", batchCode: "", expiryDate: "" };
  });
  const rest = paise(total - lines.reduce((all, line) => all + Number(line.grossCost || 0), 0));
  return { lines, other: lines.length && rest > 1 ? String(rest) : "" };
}
