import { onboardingError } from "./partnerOnboarding.js";

/** The page a food court operator opens from the invitation email. The server repeats every check. */
export const EMPTY_SIGNING = { legalName: "", tradeName: "", businessType: "", businessAddress: "", gstin: "", fssai: "", accountHolder: "", bankName: "", accountNumber: "", confirmAccountNumber: "", ifsc: "", acceptedName: "", acceptedTitle: "", signature: "", code: "", accepted: false };
export const STEPS = ["pay", "terms", "business", "bank", "accept"];
export const BUSINESS_TYPES = { SOLE_PROPRIETOR: "Sole proprietor", PARTNERSHIP: "Partnership", LLP: "LLP", PRIVATE_LIMITED: "Private limited", OTHER: "Other" };
export const PAID = { DAILY: "for each business day, one day after the payment gateway settles", WEEKLY: "every week", MONTHLY: "every month" };

/** What an operator is credited: the making cost and the profit they expect on it. Our own charges are in the selling price, never in this. */
export function operatorPay(cost, percent) {
  const making = Number(cost) || 0, profit = Math.round(making * (Number(percent) || 0)) / 100;
  return { making, profit, credited: Math.round((making + profit) * 100) / 100 };
}
export const rupees = value => `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value)}`;
/** Ordinary dishes to start from. */
export const DISHES = [["Tea", 20, 100], ["Meals", 80, 25], ["Biryani", 120, 50]];

const MESSAGES = {
  ask_for_new_link: "This link is from before online signing. Ask Bro & Bro to send a new one.",
  already_accepted: "This agreement is already signed. Open the link from your email again to download it.",
  terms_changed_reload: "The agreement was sent again. Open the newest link from your email.",
  required_information_missing: "Something is missing. Go back and check your details.",
  business_type_required: "Choose your business type.", invalid_fssai: "Check the FSSAI number. It has 14 digits.",
  invalid_or_mismatched_account_number: "The two account numbers don't match.",
  password_min_12_max_72_bytes: "Use at least 12 characters.",
  verify_payout_bank_account_first: "Your bank account is being checked again. Please email admin@broandbro.in.",
  location_configuration_changed_contact_super_admin: "Something changed at the food court. Please email admin@broandbro.in.",
  operator_already_registered_contact_super_admin: "This business already has an account. Please email admin@broandbro.in.",
  phone_already_registered_contact_super_admin: "This number already has an account. Please email admin@broandbro.in.",
};
export const operatorError = (error, fallback) => MESSAGES[error?.response?.data?.message] || onboardingError(error, fallback);

const need = message => value => !value && message, shape = (pattern, message) => value => value && !pattern.test(value) && message;
/** With an account already given, an empty one keeps it. */
const bank = rule => (value, form, data) => data.bankEnding && !form.accountNumber.trim() ? false : rule(value, form);
const RULES = {
  pay: [], terms: [],
  business: [
    ["legalName", need("Enter your registered business name.")], ["businessType", need("Choose one.")], ["businessAddress", need("Enter your registered address.")],
    ["fssai", shape(/^\d{14}$/, "Check the FSSAI number. It has 14 digits.")], ["gstin", shape(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/, "Check the GSTIN. It has 15 characters.")],
  ],
  bank: [
    ["accountHolder", bank(need("Enter the name on the account."))], ["accountNumber", bank(value => !/^\d{6,34}$/.test(value) && "Enter the account number, digits only.")],
    ["confirmAccountNumber", bank((value, form) => value !== form.accountNumber.trim() && "The two account numbers don't match.")],
    ["bankName", bank(need("Enter the bank's name."))], ["ifsc", bank(value => !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(value) && "Check the IFSC. It has 11 characters.")],
  ],
  accept: [
    ["acceptedName", need("Enter your full name.")], ["acceptedTitle", need("Enter your role in the business.")], ["signature", need("Add your signature.")],
    ["accepted", (value, form) => !form.accepted && "Tick the box to continue."],
  ],
};
export function checkStep(step, form, data) {
  for (const [field, rule] of RULES[step]) { const message = rule(String(form[field] ?? "").trim(), form, data); if (message) return { field, message }; }
  return null;
}
const DRAFT = ["legalName", "tradeName", "businessType", "businessAddress", "gstin", "fssai"];
/** What may be kept on this phone until they come back: business details only, never bank details or a signature. */
export const draftOf = form => Object.fromEntries(DRAFT.filter(key => form[key]).map(key => [key, form[key]]));

export function passwordProblem(password, again) {
  if (password.length < 12) return ["password", "Use at least 12 characters."];
  if (new TextEncoder().encode(password).length > 72) return ["password", "Use a shorter password."];
  return password === again ? null : ["again", "The two passwords don't match."];
}
