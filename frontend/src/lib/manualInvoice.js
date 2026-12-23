import { cleanGstin, customerToForm, emptyCustomer, formToCustomer, isValidGstin } from "./invoiceCustomer.js";

export const SOURCE_TYPES = [["PARTY_EVENT", "Party or event"], ["BULK_ORDER", "Bulk order"], ["REGULAR_ORDER", "Regular order"]];
export const sourceLabel = value => SOURCE_TYPES.find(([key]) => key === value)?.[1] || value;
export const TAX_CODES = [["996331", "Restaurant food"], ["996334", "Event catering"]];
const GST_RATES = ["0", "5", "18", "40"];
/** The usual rates, plus the one already on an older draft. */
export const gstChoices = current => (current === "" || GST_RATES.includes(current) ? GST_RATES : [...GST_RATES, current].sort((a, b) => a - b));

const plain = value => (value === null || value === undefined || value === "" ? "" : String(Number(value)));
const round = value => Math.round((value + Number.EPSILON) * 100) / 100;

/** A new item starts from the tax code and rate used last, so they are chosen once and not guessed. */
export const newItem = (last = {}) => ({ description: "", quantity: "1", unitPrice: "", gstRate: last.gstRate || "", hsnSac: last.hsnSac || "" });

/** Today by the device's own clock; toISOString would give yesterday before 5:30 am in India. */
export function localDate(now = new Date()) {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

export const newInvoice = (last, now) => ({
  sourceType: "PARTY_EVENT", invoiceDate: localDate(now), linked: false, linkedOrderId: "", linkedReference: "",
  ...emptyCustomer(), notes: "", discountAmount: "", lineItems: [newItem(last)],
});

export const invoiceToForm = invoice => ({
  id: invoice.id,
  sourceType: invoice.sourceType, invoiceDate: invoice.invoiceDate,
  linked: invoice.linkType === "LINKED", linkedOrderId: plain(invoice.linkedOrderId), linkedReference: invoice.linkedReference || "",
  ...customerToForm({
    name: invoice.customerName, phone: invoice.customerPhone, email: invoice.customerEmail, gstin: invoice.customerGstin,
    address: invoice.customerAddress, placeOfSupply: invoice.placeOfSupply, placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
  }),
  notes: invoice.notes || "", discountAmount: Number(invoice.discountAmount) ? plain(invoice.discountAmount) : "",
  lineItems: (invoice.lineItems || []).map(line => ({
    description: line.description, hsnSac: line.hsnSac, quantity: plain(line.quantity), unitPrice: plain(line.unitPrice), gstRate: plain(line.gstRate),
  })),
});

export function invoicePayload(form) {
  const customer = formToCustomer(form);
  return {
    sourceType: form.sourceType, linkType: form.linked ? "LINKED" : "STANDALONE",
    linkedOrderId: form.linked ? Number(form.linkedOrderId) : null, linkedReference: (form.linked && form.linkedReference.trim()) || null,
    invoiceDate: form.invoiceDate,
    customerName: customer.name, customerPhone: customer.phone, customerEmail: customer.email, customerGstin: customer.gstin,
    customerAddress: customer.address, placeOfSupply: customer.placeOfSupply, placeOfSupplyStateCode: customer.placeOfSupplyStateCode,
    notes: form.notes.trim() || null, discountAmount: Number(form.discountAmount || 0),
    lineItems: form.lineItems.map(item => ({
      description: item.description.trim(), hsnSac: item.hsnSac.trim(),
      quantity: Number(item.quantity), unitPrice: Number(item.unitPrice), gstRate: Number(item.gstRate),
    })),
  };
}

export const itemAmount = item => round(Number(item.quantity || 0) * Number(item.unitPrice || 0));

const paise = value => Math.round(value * 100 + 1e-6);

/** Mirrors the server, in paise: the discount is shared across the items by value, then GST is added to what is left. */
export function invoiceTotals(form) {
  const values = form.lineItems.map(item => paise(itemAmount(item)));
  const items = values.reduce((sum, value) => sum + value, 0), discount = paise(Number(form.discountAmount || 0));
  let value = 0, given = 0, tax = 0;
  form.lineItems.forEach((item, i) => {
    value += values[i];
    const upToHere = items ? Math.round((discount * value) / items + 1e-6) : 0;
    tax += Math.round(((values[i] - (upToHere - given)) * Number(item.gstRate || 0)) / 100 + 1e-6);
    given = upToHere;
  });
  return { items: items / 100, discount: discount / 100, taxable: (items - discount) / 100, tax: tax / 100, total: (items - discount + tax) / 100 };
}

/** Invoices finalized before GST was charged after the discount took it off the final total instead. */
export const discountAfterTax = invoice => Number(invoice.discountAmount) > 0
  && paise(Number(invoice.taxableAmount) + Number(invoice.totalTax)) !== paise(Number(invoice.grandTotal));

const decimals = (value, max) => (String(value).split(".")[1] || "").length <= max;

/** The first thing to fix, as { field, item?, message }, or null when the invoice can be saved. */
export function invoiceProblem(form) {
  if (!form.customerName.trim()) return { field: "customer", message: "Choose who this invoice is for." };
  if (!isValidGstin(cleanGstin(form.customerGstin))) return { field: "customer", message: "Check the customer's GSTIN. It should have 15 characters." };
  for (const [item, line] of form.lineItems.entries()) {
    const at = (field, message) => ({ field, item, message });
    if (!line.description.trim()) return at("description", "Say what you supplied.");
    if (!(Number(line.quantity) > 0) || !decimals(line.quantity, 3)) return at("quantity", "Enter a quantity.");
    if (line.unitPrice === "" || !(Number(line.unitPrice) >= 0) || !decimals(line.unitPrice, 2)) return at("unitPrice", "Enter the price of one.");
    if (line.gstRate === "") return at("gstRate", "Choose the GST rate.");
    if (!line.hsnSac.trim()) return at("hsnSac", "Choose or enter a tax code.");
  }
  if (!form.invoiceDate) return { field: "invoiceDate", message: "Choose the invoice date." };
  if (form.linked && !/^[1-9]\d*$/.test(form.linkedOrderId.trim())) return { field: "linkedOrderId", message: "Enter the order's ID number." };
  const discount = Number(form.discountAmount || 0);
  if (!(discount >= 0) || !decimals(form.discountAmount, 2)) return { field: "discountAmount", message: "Enter an amount in rupees." };
  if (discount > invoiceTotals(form).items) return { field: "discountAmount", message: "The discount can't be more than the items." };
  return null;
}

/** Codes are 4 to 8 digits. Anything else can be saved in a draft, but it isn't a real code. */
export const isTaxCode = value => /^\d{4,8}$/.test(value.trim());

const ERRORS = {
  linked_order_not_found: "There's no order with that ID.",
  regular_order_auto_invoice_exists: "That order already has its own invoice.",
  duplicate_live_manual_invoice: "That order already has a manual invoice. Cancel it first.",
  discount_exceeds_taxable: "The discount can't be more than the items.",
  only_draft_editable: "This invoice is no longer a draft, so it can't be changed.",
  already_finalized: "This invoice is already finalized.",
  already_cancelled: "This invoice is already cancelled.",
  concurrent_modification: "Someone else changed this invoice. Close it and open it again.",
  customer_gstin_invalid: "Check the customer's GSTIN.",
};
export const invoiceError = (error, fallback) => ERRORS[error?.response?.data?.code] || ERRORS[error?.response?.data?.message] || fallback;
