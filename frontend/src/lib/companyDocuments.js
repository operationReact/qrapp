/** Kinds of paper, in the order they are listed. Each has its own colour in company-documents.css. */
export const CATEGORIES = {
  IDENTITY: { label: "Identity", hint: "PAN, Aadhaar" },
  REGISTRATION: { label: "Registration", hint: "LLP papers, MSME" },
  TAX: { label: "Tax", hint: "GST, TAN, returns" },
  LICENCE: { label: "Licence", hint: "FSSAI, trade, fire" },
  BANK: { label: "Bank", hint: "Cheque, statements" },
  AGREEMENT: { label: "Agreement", hint: "Lease, vendors" },
  OTHER: { label: "Other", hint: "Anything else" },
};
export const MAX_FILE = 15 * 1024 * 1024;
export const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,.docx,.xlsx";
const SOON = 45, DAY = 86400000;

const MESSAGES = {
  file_required: "Choose a file.",
  file_too_large: "That file is too big. Use one up to 15 MB.",
  file_type: "Use a PDF, a photo, or a Word or Excel file.",
  file_unreadable: "That file couldn't be read. Choose it again.",
  details_required: "Check the name and the type.",
  invalid_signature: "No signature was found in that picture. Use a clear one on white paper.",
  director_signs: "This director signs for the company. Choose another one first.",
  director_signature_missing: "Add their signature first.",
  director_consent_required: "Tick the box first.",
  not_found: "It was already removed. Refresh the page.",
};
export function documentsError(error, fallback) {
  const status = error?.response?.status, data = error?.response?.data, code = typeof data === "string" ? data.trim() : data?.message;
  if (MESSAGES[code]) return MESSAGES[code];
  if (status === 413) return MESSAGES.file_too_large;
  if (status === 403) return "Only a super admin can do this.";
  return error?.response ? fallback : "No connection. Check your internet and try again.";
}

const words = date => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** How close a paper is to running out: null when it has no end date. */
export function expiry(expiresOn, today) {
  if (!expiresOn) return null;
  const days = Math.round((Date.parse(expiresOn) - Date.parse(today)) / DAY);
  if (days < 0) return { state: "over", text: `Expired ${words(expiresOn)}` };
  if (days <= SOON) return { state: "soon", text: days === 0 ? "Expires today" : `Expires in ${days} ${days === 1 ? "day" : "days"}` };
  return { state: "fine", text: `Valid till ${words(expiresOn)}` };
}
export const sizeWords = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** A readable name from a file name. Camera names say nothing, so those are left for the person to fill in. */
export function titleFrom(fileName) {
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return /^(img|image|dsc|pxl|screenshot|whatsapp|scan|photo|document|\d)/i.test(name) ? "" : name.slice(0, 160);
}
export function categoryFrom(text) {
  const all = [["IDENTITY", /\b(pan|aadh?aa?r|passport|voter|driving)\b/i], ["LICENCE", /fssai|licen[cs]e|trade|fire/i], ["TAX", /\bgst|\btan\b|\btax|\bitr\b|return/i], ["REGISTRATION", /incorporat|registration|\bllp\b|\bmsme\b|udyam/i], ["BANK", /bank|cheque|statement/i], ["AGREEMENT", /agreement|lease|contract|\bmou\b/i]];
  return all.find(([, pattern]) => pattern.test(text))?.[0] || null;
}
export const fileProblem = file => !file.size ? "That file is empty." : file.size > MAX_FILE ? MESSAGES.file_too_large : null;

/** What can be shown on the page itself. Others are downloaded. */
export const isPicture = type => type.startsWith("image/");
