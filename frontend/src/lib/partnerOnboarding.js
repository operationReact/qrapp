/** Checks for the page a partner opens from the invitation email. The server repeats all of them. */
export const EMPTY_ACCEPTANCE = { legalName: "", businessType: "", address: "", city: "", state: "", pincode: "", gstin: "", pan: "", accountHolder: "", bankName: "", accountNumber: "", confirmAccountNumber: "", ifsc: "", acceptedName: "", acceptedTitle: "", signature: "", cheque: "", code: "", accepted: false, password: "" };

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
  invalid_otp: "That code isn't right. Check it and try again.", invalid_or_expired_otp: "That code has expired. Send a new one.",
  too_many_verification_attempts: "Too many wrong codes. Send a new one.", too_many_requests: "You've asked for several codes. Wait an hour and try again.",
  resend_cooldown: "A code was sent a moment ago. Wait a minute before asking for another.", code_not_sent: "The WhatsApp code didn't go out. Try again in a minute.",
  pan_required: "Add the PAN so we can pay you.", cheque_required: "Add a photo of a cancelled cheque or passbook.", cheque_too_big: "That photo is too big. Take another one.", invalid_cheque: "That photo couldn't be read. Take another one.",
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
    ["gstin", shape(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Check the GSTIN. It has 15 characters.")], ["pan", (value, form, data) => !value && data.ratePercent != null ? "Enter the PAN so we can pay you." : shape(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "Check the PAN. It has 10 characters.")(value)],
  ],
  bank: [
    ["accountHolder", need("Enter the name on the account.")], ["accountNumber", value => !/^\d{6,34}$/.test(value) && "Enter the account number, digits only."],
    ["confirmAccountNumber", (value, form) => value !== form.accountNumber.trim() && "The two account numbers don't match."],
    ["bankName", need("Enter the bank's name.")], ["ifsc", value => !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(value) && "Check the IFSC. It has 11 characters."],
    ["cheque", (value, form, data) => data.bankRequired && !value && "Add a photo of a cancelled cheque or passbook."],
  ],
  accept: [
    ["acceptedName", need("Enter your full name.")], ["acceptedTitle", need("Enter your role in the company.")], ["signature", need("Add your signature.")],
    ["password", (value, form, data) => !data.hasLogin && (form.password.length < 10 ? "Use at least 10 characters." : new TextEncoder().encode(form.password).length > 72 && "Use a shorter password.")],
    ["accepted", (value, form) => !form.accepted && "Tick the box to continue."],
  ],
};

/** The steps this partner goes through. Bank details already on file aren't asked for again. */
export const stepsFor = (data) => ["terms", "company", ...(data.bankKnown ? [] : ["bank"]), "accept"];

/** How far the building in the picture has come: 0 is the plan, 4 is ready to open, 5 is open. */
export const buildingStage = (step) => ({ welcome: 0, terms: 1, company: 2, bank: 3, accept: 4, done: 5 }[step] ?? 0);

const BANK = ["accountHolder", "accountNumber", "confirmAccountNumber", "bankName", "ifsc", "cheque"];
/** Bank details are all or nothing: skipping leaves none of them behind. */
export const withoutBank = (form) => ({ ...form, ...Object.fromEntries(BANK.map((key) => [key, ""])) });

const DRAFT = ["legalName", "address", "city", "state", "pincode", "gstin"];
/** What may be kept on this phone until they come back: company details only, never bank, PAN, password or signature. */
export const draftOf = (form) => Object.fromEntries(DRAFT.filter((key) => form[key]).map((key) => [key, form[key]]));

export const joined = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Fits a photo from a phone into something quick to send. */
export async function chequePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight)), canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale);
    const c = canvas.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, canvas.width, canvas.height); c.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally { URL.revokeObjectURL(url); }
}

export function checkStep(step, form, data) {
  for (const [field, rule] of RULES[step]) { const message = rule(String(form[field] ?? "").trim(), form, data); if (message) return { field, message }; }
  return null;
}
