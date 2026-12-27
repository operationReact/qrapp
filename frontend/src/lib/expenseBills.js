export const EXPENSE_CATEGORIES = { INGREDIENTS: "Ingredients", MRP_STOCK: "MRP stock", PACKAGING: "Packaging", SALARIES: "Salaries", UTILITIES: "Utilities", RENT: "Rent", MAINTENANCE: "Maintenance", TRANSPORT: "Transport", COMMISSION: "Commission", OTHER: "Other" };
export const BILL_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const MAX_BYTES = 8 * 1024 * 1024;

export const isPdf = file => file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");

/** Why this file can't be sent, or null when it is fine. Photos are shrunk before upload, so only PDFs have a size limit here. */
export function fileProblem(file) {
  if (isPdf(file)) return file.size > MAX_BYTES ? "This PDF is larger than 8 MB." : null;
  return /^image\//.test(file.type) ? null : "Use a photo or a PDF.";
}

const UPLOAD_ERRORS = {
  bill_already_uploaded: "This bill was already uploaded.",
  bill_file_too_large: "This file is larger than 8 MB.",
  bill_file_type: "This file couldn't be opened. Use a photo or a PDF.",
  bill_file_empty: "This file is empty.",
  bill_pdf_locked: "This PDF has a password. Remove it, or take a photo of the bill.",
  bill_pdf_pages: "This PDF has more than 10 pages. Upload only the bill.",
  location_access_denied: "You don't have access to this location's expenses.",
  bill_already_handled: "Someone already approved or discarded this bill.",
  bill_not_found: "This bill was already handled.",
  invalid_expense: "Check the date, category and amount.",
  invalid_bill_tax: "Enter the GST printed on the bill. It must be less than the total.",
  company_buys_mrp_stock: "Bro & Bro buys the MRP stock here, so only a super admin can approve this bill.",
  invalid_bill_item: "Check the items: each needs a name, and amounts above zero.",
};
export function billError(error, fallback) {
  if (error && !error.response) return error.isAxiosError ? "No connection. Please try again." : fallback;
  return UPLOAD_ERRORS[error.response.data?.message] || (error.response.status === 413 ? UPLOAD_ERRORS.bill_file_too_large : fallback);
}

const READ_ERRORS = {
  not_a_bill: "This doesn't look like a bill.",
  unreadable: "The AI couldn't read this bill.",
  ai_unavailable: "The AI reader is not responding right now.",
  ai_account_problem: "The AI account needs attention (credit or access).",
  ai_not_set_up: "The AI reader isn't set up on this server.",
};
export const readError = code => READ_ERRORS[code] || READ_ERRORS.unreadable;

export function billForm(bill) {
  return {
    vendorName: bill.vendorName || "", amount: bill.totalAmount == null ? "" : String(bill.totalAmount), billDate: bill.billDate || "",
    category: bill.category || "", summary: bill.summary || "", billNumber: bill.billNumber || "",
    tax: bill.taxAmount == null ? "" : String(bill.taxAmount), gstCredit: null,
    items: (bill.items || []).map(itemForm),
  };
}

/** What is still needed before approval, or null when the bill is ready. */
export function missingField(form, today) {
  const amount = Number(form.amount);
  if (!form.amount || !(amount > 0) || !/^\d{1,12}(\.\d{1,2})?$/.test(String(form.amount))) return "Enter the total amount.";
  if (!form.billDate) return "Enter the bill date.";
  if (form.billDate > today) return "The bill date can't be in the future.";
  if (!form.category) return "Choose a category.";
  if (!form.vendorName.trim() && !form.summary.trim()) return "Enter the supplier or what was bought.";
  if (form.category === MRP_STOCK && form.tax && (!/^\d{1,12}(\.\d{1,2})?$/.test(String(form.tax)) || Number(form.tax) >= amount)) return "Check the GST on this bill.";
  return itemProblem(form.items);
}

export const MRP_STOCK = "MRP_STOCK";
/** GST is claimed only on stock bills that show GST. Until someone answers, a matching GST number on the bill decides. */
export function claimsGst(form, bill, buyer) {
  if (form.category !== MRP_STOCK || !(Number(form.tax) > 0)) return false;
  return form.gstCredit ?? Boolean(buyer?.gstin && bill?.buyerGstin === buyer.gstin);
}

export const approvalBody = (form, gstCredit = false) => ({
  vendorName: form.vendorName.trim(), amount: form.amount, billDate: form.billDate, category: form.category,
  summary: form.summary.trim(), billNumber: form.billNumber.trim(),
  items: filledItems(form.items).map(i => ({ name: i.name.trim(), quantity: i.quantity || null, unit: i.unit.trim() || null, rate: i.rate || null, amount: i.amount || null })),
  ...(form.category === MRP_STOCK && { taxAmount: form.tax || null, gstCredit }),
});

// Items on a bill
const text = v => v == null ? "" : String(v);
export const itemForm = i => ({ name: i?.name || "", quantity: text(i?.quantity), unit: i?.unit || "", rate: text(i?.rate), amount: text(i?.amount) });
const filledItems = (items = []) => items.filter(i => i.name.trim() || i.quantity || i.rate || i.amount);
const valid = (v, decimals) => !v || (Number(v) > 0 && new RegExp(`^\\d{1,9}(\\.\\d{1,${decimals}})?$`).test(v));

function itemProblem(items) {
  for (const i of filledItems(items)) {
    if (!i.name.trim()) return "Every item needs a name.";
    if (!valid(i.quantity, 3) || !valid(i.rate, 2) || !valid(i.amount, 2)) return `Check the numbers for ${i.name.trim()}.`;
  }
  return null;
}

/** Changing the quantity or rate updates the line amount. */
export function editItem(item, name, value) {
  const next = { ...item, [name]: value };
  if ((name === "quantity" || name === "rate") && Number(next.quantity) > 0 && Number(next.rate) > 0)
    next.amount = String(Math.round(Number(next.quantity) * Number(next.rate) * 100) / 100);
  return next;
}

/** Whether the items explain the bill total, with or without tax. Null when some amounts are missing. */
export function itemsCheck(form, tax) {
  const items = filledItems(form.items), total = Number(form.amount);
  if (!items.length || !(total > 0) || items.some(i => !(Number(i.amount) > 0))) return null;
  const sum = Math.round(items.reduce((a, i) => a + Number(i.amount), 0) * 100) / 100;
  const near = v => Math.abs(v - total) <= Math.max(1, total * 0.02);
  return { sum, matches: near(sum) || near(sum + Number(tax || 0)) };
}

const SMALL = { kg: "g", litre: "ml" };
/** Stored in kg and litres; under one is read more easily in grams and millilitres. */
export function quantityText(quantity, unit) {
  if (quantity == null || quantity === "") return "";
  const n = Number(quantity);
  return n < 1 && SMALL[unit] ? `${Math.round(n * 1000)} ${SMALL[unit]}` : `${n}${unit ? ` ${unit}` : ""}`;
}
/** Paise only when there are some. */
export const rupees = n => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: Number(n || 0) % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(Number(n || 0));
export const lineText = i => [quantityText(i.quantity, i.unit), i.rate && `at ${rupees(i.rate)}${i.unit ? `/${i.unit}` : ""}`].filter(Boolean).join(" ");

/** Percentage change since the previous purchase, or null when there is nothing to compare or no change. */
export function priceChange(item) {
  const now = Number(item.lastRate), before = Number(item.previousRate);
  if (!(now > 0) || !(before > 0)) return null;
  return Math.round((now - before) / before * 100) || null;
}

// Periods. Dates are YYYY-MM-DD in the business time zone.
export const PERIODS = { month: "This month", last: "Last month", quarter: "Last 3 months", year: "This year" };
const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
export function periodRange(period, today) {
  const [y, m] = today.split("-").map(Number);
  if (period === "last") return { from: iso(y, m - 2, 1), to: iso(y, m - 1, 0) };
  if (period === "quarter") return { from: iso(y, m - 3, 1), to: today };
  if (period === "year") return { from: iso(y, 0, 1), to: today };
  return { from: iso(y, m - 1, 1), to: today };
}
export function monthRange(date, today) {
  const [y, m] = date.split("-").map(Number), to = iso(y, m, 0);
  return { from: iso(y, m - 1, 1), to: to > today ? today : to };
}
export function groupByDate(rows) {
  const groups = [];
  for (const row of rows) {
    if (groups.at(-1)?.date !== row.expenseDate) groups.push({ date: row.expenseDate, rows: [] });
    groups.at(-1).rows.push(row);
  }
  return groups;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const isMonth = ({ from, to }) => from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7);
const day = (d, year) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)}${year ? ` ${d.slice(0, 4)}` : ""}`;
export function periodLabel(range) {
  if (isMonth(range)) return `${MONTHS[Number(range.from.slice(5, 7)) - 1]} ${range.from.slice(0, 4)}`;
  return `${day(range.from, range.from.slice(0, 4) !== range.to.slice(0, 4))} to ${day(range.to, true)}`;
}
/** The month before or after the one the range starts in; null when that month hasn't begun. */
export function shiftMonth(range, step, today) {
  const [y, m] = range.from.split("-").map(Number), from = iso(y, m - 1 + step, 1);
  return from > today ? null : monthRange(from, today);
}
/** The month before, cut to the same number of days while the month shown is still running. Null when the range isn't a month. */
export function comparisonRange(range, today) {
  if (!isMonth(range)) return null;
  const [y, m] = range.from.split("-").map(Number), end = iso(y, m - 1, 0), running = range.to === today && range.to !== iso(y, m, 0);
  if (!running && range.to !== iso(y, m, 0)) return null;
  const same = `${end.slice(0, 8)}${range.to.slice(8)}`;
  return { from: iso(y, m - 2, 1), to: running && same < end ? same : end, running, month: MONTHS[Number(end.slice(5, 7)) - 1] };
}
export function comparisonText(total, before, comparison) {
  if (!comparison || !(Number(before) > 0)) return "";
  const difference = Math.round(Number(total) - Number(before)), than = comparison.running ? `by this day in ${comparison.month}` : `in ${comparison.month}`;
  return difference === 0 ? `Same as ${than}` : `${rupees(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than ${than}`;
}
