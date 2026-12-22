export const EXPENSE_CATEGORIES = { INGREDIENTS: "Ingredients", PACKAGING: "Packaging", SALARIES: "Salaries", UTILITIES: "Utilities", RENT: "Rent", MAINTENANCE: "Maintenance", TRANSPORT: "Transport", COMMISSION: "Commission", OTHER: "Other" };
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
  return null;
}

export const approvalBody = form => ({
  vendorName: form.vendorName.trim(), amount: form.amount, billDate: form.billDate, category: form.category,
  summary: form.summary.trim(), billNumber: form.billNumber.trim(),
});
