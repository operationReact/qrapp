import { clausesOf } from "./agreement.js";
import { onboardingError } from "./partnerOnboarding.js";

/** The page a food court operator opens from the invitation email. The server repeats every check. */
export const EMPTY_SIGNING = { legalName: "", tradeName: "", businessType: "", addressLine: "", city: "", state: "", pincode: "", hasFssai: true, fssai: "", hasGst: true, gstin: "", accountHolder: "", bankName: "", accountNumber: "", confirmAccountNumber: "", ifsc: "", acceptedName: "", acceptedTitle: "", signature: "", code: "", accepted: false };
export const STEPS = ["terms", "business", "bank", "accept"];
export const BUSINESS_TYPES = { SOLE_PROPRIETOR: "Sole proprietor", PARTNERSHIP: "Partnership", LLP: "LLP", PRIVATE_LIMITED: "Private limited", OTHER: "Other" };
export const PAID = { DAILY: "for each business day, one day after the payment gateway settles", WEEKLY: "every week", MONTHLY: "every month" };
/** The first two digits of a GSTIN are its state. */
export const STATES = { "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", 10: "Bihar", 11: "Sikkim", 12: "Arunachal Pradesh", 13: "Nagaland", 14: "Manipur", 15: "Mizoram", 16: "Tripura", 17: "Meghalaya", 18: "Assam", 19: "West Bengal", 20: "Jharkhand", 21: "Odisha", 22: "Chhattisgarh", 23: "Madhya Pradesh", 24: "Gujarat", 26: "Dadra and Nagar Haveli and Daman and Diu", 27: "Maharashtra", 29: "Karnataka", 30: "Goa", 31: "Lakshadweep", 32: "Kerala", 33: "Tamil Nadu", 34: "Puducherry", 35: "Andaman and Nicobar Islands", 36: "Telangana", 37: "Andhra Pradesh", 38: "Ladakh" };
/** The first four letters of an IFSC are its bank. */
const BANKS = { SBIN: "State Bank of India", HDFC: "HDFC Bank", ICIC: "ICICI Bank", UTIB: "Axis Bank", KKBK: "Kotak Mahindra Bank", PUNB: "Punjab National Bank", BARB: "Bank of Baroda", CNRB: "Canara Bank", UBIN: "Union Bank of India", IDIB: "Indian Bank", IOBA: "Indian Overseas Bank", BKID: "Bank of India", CBIN: "Central Bank of India", UCBA: "UCO Bank", MAHB: "Bank of Maharashtra", PSIB: "Punjab and Sind Bank", INDB: "IndusInd Bank", YESB: "Yes Bank", IDFB: "IDFC First Bank", IBKL: "IDBI Bank", FDRL: "Federal Bank", SIBL: "South Indian Bank", KVBL: "Karur Vysya Bank", KARB: "Karnataka Bank", CIUB: "City Union Bank", RATN: "RBL Bank", BDBL: "Bandhan Bank", AUBL: "AU Small Finance Bank", TMBL: "Tamilnad Mercantile Bank", DCBL: "DCB Bank" };
export const bankOf = ifsc => BANKS[ifsc.slice(0, 4)] || "";
/** What a complete GSTIN already tells: the state and the PAN inside it. */
export const gstFacts = gstin => GSTIN.test(gstin) ? { state: STATES[gstin.slice(0, 2)] || "", pan: gstin.slice(2, 12) } : null;
/** The kind of business, when its registered name says so. */
export const typeFrom = name => /\b(pvt|private)\b.*\b(ltd|limited)\b/i.test(name) ? "PRIVATE_LIMITED" : /\bLLP\b/i.test(name) ? "LLP" : "";

const MESSAGES = {
  ask_for_new_link: "This link is from before online signing. Ask Bro & Bro to send a new one.",
  already_accepted: "This agreement is already signed. Open the link from your email again to download it.",
  terms_changed_reload: "The agreement was sent again. Open the newest link from your email.",
  required_information_missing: "Something is missing. Go back and check your details.",
  business_type_required: "Choose your business type.", invalid_fssai: "Check the FSSAI number. It has 14 digits.", invalid_gstin: "Check the GSTIN. It has 15 characters.", invalid_ifsc: "Check the IFSC. It has 11 characters.",
  invalid_or_mismatched_account_number: "The two account numbers don't match.",
  password_min_12_max_72_bytes: "Use at least 12 characters.",
  verify_payout_bank_account_first: "Your bank account is being checked again. Please email admin@broandbro.in.",
  location_configuration_changed_contact_super_admin: "Something changed at the food court. Please email admin@broandbro.in.",
  operator_already_registered_contact_super_admin: "This business already has an account. Please email admin@broandbro.in.",
  phone_already_registered_contact_super_admin: "This number already has an account. Please email admin@broandbro.in.",
};
export const operatorError = (error, fallback) => MESSAGES[error?.response?.data?.message] || onboardingError(error, fallback);

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
const need = message => value => !value && message;
/** A number of a fixed length: says how many are missing, since that is the usual mistake. */
const long = (length, unit, pattern, name) => value => value.length !== length ? `${name} has ${length} ${unit}. This one has ${value.length}.` : !pattern.test(value) && `This doesn't look like ${name === "An IFSC" ? "an IFSC" : name === "A GSTIN" ? "a GSTIN" : "a PIN code"}. Check it again.`;
const pin = long(6, "digits", /^[1-9]\d{5}$/, "A PIN code"), gst = long(15, "characters", GSTIN, "A GSTIN"), ifsc = long(11, "characters", /^[A-Z]{4}0[A-Z0-9]{6}$/, "An IFSC"), fssai = value => value.length !== 14 && `An FSSAI number has 14 digits. This one has ${value.length}.`;
/** With an account already given, an empty one keeps it. */
const bank = rule => (value, form, data) => data?.bankEnding && !form.accountNumber.trim() ? false : rule(value, form);
const RULES = {
  terms: [],
  business: [
    ["legalName", need("Enter your registered business name.")], ["businessType", need("Choose your business type.")],
    ["addressLine", need("Enter the building and street.")], ["pincode", value => !value ? "Enter the PIN code." : pin(value)], ["city", need("Enter the city.")], ["state", need("Choose the state.")],
    ["fssai", (value, form) => form.hasFssai && (value ? fssai(value) : "Enter the number, or choose Not yet.")], ["gstin", (value, form) => form.hasGst && (value ? gst(value) : "Enter the GSTIN, or choose Not registered.")],
  ],
  bank: [
    ["accountNumber", bank(value => !value ? "Enter the account number." : !/^\d{6,34}$/.test(value) && "This account number is too short. Check it again.")],
    ["confirmAccountNumber", bank((value, form) => value !== form.accountNumber.trim() && "The two account numbers don't match.")],
    ["ifsc", bank(value => !value ? "Enter the IFSC." : ifsc(value))], ["bankName", bank(need("Enter the bank's name."))], ["accountHolder", bank(need("Enter the name on the account."))],
  ],
  accept: [
    ["acceptedName", need("Enter your full name.")], ["acceptedTitle", need("Enter your role in the business.")], ["signature", need("Add your signature.")],
    ["accepted", (value, form) => !form.accepted && "Tick the box to continue."],
  ],
};
/** Everything to correct on one page, in the order it is shown: the field's name and what to do. */
export const problemsOf = (step, form, data) => Object.fromEntries(RULES[step].map(([field, rule]) => [field, rule(String(form[field] ?? "").trim(), form, data)]).filter(([, message]) => message));
/** One field, checked when they leave it. An empty one is left alone until they go on. */
export const problemAfter = (step, field, form, data) => String(form[field] ?? "").trim() ? problemsOf(step, form, data)[field] : undefined;

const FROM_SERVER = { letters: "Use English letters and numbers here.", too_long: "This is too long. Shorten it.", required: "This is needed.", invalid: "Check this again." };
/** The server's own list of what to correct, beside the same fields. */
export const serverProblems = error => { const fields = error?.response?.data?.fields; return fields ? Object.fromEntries(Object.entries(fields).map(([field, code]) => [field, FROM_SERVER[code] || FROM_SERVER.invalid])) : null; };

const clean = value => String(value || "").trim().replace(/\s+/g, " ");
export const detailsOf = form => ({ legalName: clean(form.legalName), tradeName: clean(form.tradeName), businessType: form.businessType, addressLine: clean(form.addressLine), city: clean(form.city), state: form.state, pincode: form.pincode, fssai: form.hasFssai ? form.fssai : "", gstin: form.hasGst ? form.gstin : "" });
export const addressOf = ({ addressLine, city, state, pincode }) => `${clean(addressLine)}, ${clean(city)}, ${state} ${pincode}`;
/** What signing sends: the details, and the address as one line. */
export const signingOf = form => ({ ...detailsOf(form), businessAddress: addressOf(form), ...Object.fromEntries(["accountHolder", "bankName", "accountNumber", "confirmAccountNumber", "ifsc", "acceptedName", "acceptedTitle", "signature", "code", "accepted"].map(key => [key, form[key]])) });
/** The form as it opens: what we know, and "not yet" where they left a licence out before. */
export function formFrom(details, contactName) {
  const known = Object.fromEntries(Object.entries(details || {}).filter(([key, value]) => value && key in EMPTY_SIGNING)), before = Boolean(known.businessType);
  return { ...EMPTY_SIGNING, businessType: typeFrom(known.legalName || ""), ...known, hasFssai: Boolean(known.fssai) || !before, hasGst: Boolean(known.gstin) || !before, acceptedName: contactName || "" };
}
const DRAFT = ["legalName", "tradeName", "businessType", "addressLine", "city", "state", "pincode", "hasFssai", "fssai", "hasGst", "gstin"];
/** What may be kept on this phone while they type: business details only, never bank details or a signature. */
export const draftOf = form => Object.fromEntries(DRAFT.map(key => [key, form[key]]));

/** The parts of the agreement that a change can be asked for, numbered as they are read. The server cuts it the same way. */
export const suggestionParts = terms => clausesOf(terms).clauses.map(({ title, text }, index) => ({ index, heading: `${index + 1}. ${title}`, text }));

/** An agreement of today covers more than the operator's own items. Older ones don't. */
export const hasExtras = terms => /^\d+\. Party orders/im.test(terms || "") && /^\d+\. (Extra income from Bro & Bro products|Bro & Bro Exclusive Products)/m.test(terms || "");

export function passwordProblem(password, again) {
  if (password.length < 12) return ["password", "Use at least 12 characters."];
  if (new TextEncoder().encode(password).length > 72) return ["password", "Use a shorter password."];
  return password === again ? null : ["again", "The two passwords don't match."];
}
