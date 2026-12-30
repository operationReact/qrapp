/** Payouts from Razorpay to the bank. Amounts arrive in rupees. */
const n = value => Number(value || 0);
const cents = value => Math.round(n(value) * 100) / 100;

/** Every state has its own colour in settlements.css. */
export const STATES = {
  processed: { label: "Paid to bank", key: "paid" },
  created: { label: "Being sent", key: "sending" },
  failed: { label: "Failed", key: "failed" },
};
export const stateOf = row => STATES[row.status] || { label: row.status, key: "sending" };

export const FILTERS = { all: "All", paid: "Paid", sending: "Being sent", failed: "Failed" };

export function pick(rows, { state = "all", account = "all", search = "" }) {
  const text = search.trim().toLowerCase();
  return rows.filter(row => (state === "all" || stateOf(row).key === state)
    && (account === "all" || (account === "old") === Boolean(row.oldAccount))
    && (!text || [row.utr, row.id].some(value => String(value || "").toLowerCase().includes(text))));
}

/** Adds up payouts that were paid. Those whose details are still coming count only towards the amount paid. */
export function addUp(rows) {
  const paid = rows.filter(row => row.status === "processed"), known = paid.filter(row => row.complete);
  const sum = (list, field) => cents(list.reduce((total, row) => total + n(row[field]), 0));
  return {
    settled: sum(paid, "amount"), count: paid.length, waiting: paid.length - known.length, explained: sum(known, "amount"),
    collected: sum(known, "collected"), charges: sum(known, "charges"), chargesGst: sum(known, "chargesGst"),
    refunds: sum(known, "refunds"), other: sum(known, "other"), payments: known.reduce((total, row) => total + n(row.payments), 0),
  };
}

/** The steps from what customers paid to what reached the bank. They always add up. */
export function steps(total, net) {
  return [
    { key: "collected", label: "Customers paid", value: cents(total.collected) },
    { key: "charges", label: "Razorpay charges", value: -cents(total.charges) },
    { key: "gst", label: "GST on charges", value: -cents(total.chargesGst) },
    { key: "refunds", label: "Refunds", value: -cents(total.refunds) },
    { key: "other", label: "Other adjustments", value: cents(total.other) },
    { key: "net", label: "Reached the bank", value: cents(net) },
  ].filter(step => step.key === "collected" || step.key === "net" || Math.abs(step.value) >= 0.005);
}

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
export const dayOf = value => DAY.format(new Date(value));

/** Paid amounts for the chart: one bar a day with a payout, oldest first; by month when there are many. */
export function bars(rows) {
  const group = size => {
    const sums = new Map();
    rows.filter(row => row.status === "processed").forEach(row => { const key = dayOf(row.createdAt).slice(0, size); sums.set(key, cents((sums.get(key) || 0) + n(row.amount))); });
    return [...sums].map(([key, amount]) => ({ key, amount })).sort((a, b) => a.key.localeCompare(b.key));
  };
  const days = group(10);
  return days.length > 31 ? group(7) : days;
}

export const LINE = { payment: "Payment", refund: "Refund", adjustment: "Adjustment", transfer: "Transfer" };
export const METHODS = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emi: "EMI" };
export const lineTitle = line => (line.orderNumber ? `Order ${line.orderNumber}` : line.topUp ? "Wallet top-up" : LINE[line.type] || line.type);

const cell = value => {
  const text = String(value ?? "");
  // A leading = + - @ would run as a formula in Excel, except in plain numbers.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csv = rows => `\ufeff${rows.map(row => row.map(cell).join(",")).join("\r\n")}`;
export const payoutsCsv = rows => csv([
  ["Date", "Settlement ID", "Bank reference (UTR)", "Status", "Razorpay account", "Payments", "Customers paid", "Razorpay charges", "GST on charges", "Refunds", "Other", "Paid to bank"],
  ...rows.map(row => [dayOf(row.createdAt), row.id, row.utr, stateOf(row).label, row.oldAccount ? "Old" : "New", ...(row.complete ? [row.payments, row.collected, row.charges, row.chargesGst, row.refunds, row.other] : Array(6).fill("Pending")), row.amount]),
]);
export const linesCsv = lines => csv([
  ["Date", "Type", "Order", "Location", "Method", "Razorpay ID", "Amount", "Razorpay charges", "GST on charges", "Net"],
  ...lines.map(line => [line.createdAt ? dayOf(line.createdAt) : "", LINE[line.type] || line.type, line.orderNumber || (line.topUp ? "Wallet top-up" : ""), line.location, METHODS[line.method] || line.method, line.entityId, line.amount, line.charges, line.chargesGst, line.net]),
]);
