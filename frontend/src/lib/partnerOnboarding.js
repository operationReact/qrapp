/** Checks for the page a partner opens from the invitation email. The server repeats all of them. */
export const EMPTY_ACCEPTANCE = { legalName: "", businessType: "", address: "", city: "", state: "", pincode: "", gstin: "", pan: "", accountHolder: "", bankName: "", accountNumber: "", confirmAccountNumber: "", ifsc: "", acceptedName: "", acceptedTitle: "", signature: "", accepted: false, password: "" };

const MESSAGES = {
  invitation_invalid_or_expired: "This link has expired or was replaced by a newer one. Ask Bro & Bro to send it again.",
  terms_changed_reload: "The terms have changed. Open the link from your email again.",
  already_accepted: "This agreement was already signed. Open the link from your email again to download it.",
  phone_taken: "Your mobile number already has another Bro & Bro login. Please email admin@broandbro.in.",
  partner_inactive: "This invitation is on hold. Please email admin@broandbro.in.",
  commission_changed_ask_for_new_link: "The commission has changed since this was sent. Ask Bro & Bro for a new link.",
  ask_for_new_link: "Ask Bro & Bro to send a new link.",
  unsupported_pdf_character_use_latin_script: "Please use English letters in your name, company and address.",
  invalid_gstin: "Check the GSTIN.", invalid_pan: "Check the PAN.", invalid_ifsc: "Check the IFSC.", invalid_pincode: "Check the PIN code.",
  signature_required: "Add your signature.", invalid_signature: "That signature couldn't be read. Clear it and sign again.",
  account_numbers_do_not_match: "The two account numbers don't match.",
};
export const onboardingError = (error, fallback) => MESSAGES[error?.response?.data?.message] || fallback;

const need = message => value => !value && message, shape = (pattern, message) => value => value && !pattern.test(value) && message;
const RULES = {
  terms: [],
  company: [
    ["legalName", need("Enter your registered company name.")], ["address", need("Enter your registered address.")], ["city", need("Enter the city.")],
    ["pincode", value => !/^\d{6}$/.test(value) && "Enter 6 digits."], ["state", need("Enter the state.")],
    ["gstin", shape(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Check the GSTIN. It has 15 characters.")], ["pan", shape(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "Check the PAN. It has 10 characters.")],
  ],
  bank: [
    ["accountHolder", need("Enter the name on the account.")], ["accountNumber", value => !/^\d{6,34}$/.test(value) && "Enter the account number, digits only."],
    ["confirmAccountNumber", (value, form) => value !== form.accountNumber.trim() && "The two account numbers don't match."],
    ["bankName", need("Enter the bank's name.")], ["ifsc", value => !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(value) && "Check the IFSC. It has 11 characters."],
  ],
  accept: [
    ["acceptedName", need("Enter your full name.")], ["acceptedTitle", need("Enter your role in the company.")], ["signature", need("Add your signature.")],
    ["password", (value, form, data) => !data.hasLogin && (form.password.length < 10 ? "Use at least 10 characters." : new TextEncoder().encode(form.password).length > 72 && "Use a shorter password.")],
    ["accepted", (value, form) => !form.accepted && "Tick the box to continue."],
  ],
};

export function checkStep(step, form, data) {
  for (const [field, rule] of RULES[step]) { const message = rule(String(form[field] ?? "").trim(), form, data); if (message) return { field, message }; }
  return null;
}
