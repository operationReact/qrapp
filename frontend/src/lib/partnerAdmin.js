/** Rules behind the Corporate Partners screens. */
export const EMPTY_PARTNER = {
  legalName: "", displayName: "", primaryContactName: "",
  primaryContactEmail: "", primaryContactPhone: "", alternateContactPhone: "",
  businessType: "", registeredAddress: "", city: "", state: "", pincode: "",
  gstRegistered: false, gstin: "", pan: "", tan: "", fssai: "",
  accountHolderName: "", bankName: "", accountNumber: "", ifsc: "", upiId: "", logoUrl: "",
};

const MESSAGES = {
  location_primary_partner_exists: "This location already has a main partner. Add this one as an additional partner.",
  partner_location_exists: "This partner already has this location.",
  partner_location_inactive: "This location was already removed.",
  location_inactive: "This location is turned off.",
  location_not_found: "This location no longer exists.",
  invalid_effective_dates: "The end date must be after the start date.",
  partner_inactive: "Turn the partner on first.",
  partner_location_required: "Give this partner a location first.",
  phone_taken: "This phone number already has a login.",
  invalid_phone_number: "Enter a valid Indian mobile number.",
  partner_user_inactive: "Turn on this person's access first.",
  user_inactive: "This person's account is turned off.",
  partner_terms_required: "Read and sign your agreement first.",
  partner_terms_signature_required: "Add your signature to the agreement first.",
  signature_required: "Add your signature.",
  company_signature_missing: "The invoice signature couldn't be read. Upload it again in Invoice settings, or choose Someone else signs.",
  invalid_signature: "That signature couldn't be read. Clear it and sign again.",
  partner_already_onboarded: "This partner has already signed online.",
  invitation_just_sent: "An invitation was sent a moment ago. Wait 30 seconds and try again.",
  invalid_commission: "Enter a commission from 0 to 100, with up to 2 decimals.",
  no_open_invitation: "There's no open invitation to cancel.",
  unsupported_pdf_character_use_latin_script: "Use English letters only. Write amounts as Rs or INR instead of the rupee sign.",
  field_too_long: "That's too long.",
  invalid_cc: "One of the copied emails isn't right.",
  too_many_cc: "Copy up to 10 people.",
  answer_suggestions_first: "Reply to their suggestions first.",
  agreed_changes_would_be_lost: "You agreed changes with this partner. To switch the commission on or off, cancel the invitation first and start again.",
  nothing_to_answer: "They took their suggestions back, or someone already replied. Refresh the page.",
  answer_every_suggestion: "Their suggestions have changed. Refresh the page.",
  wording_not_changed: "Change the wording of each part you agreed to.",
  signature_confirmation_required: "Tick the box to sign the new wording.",
  partner_checks_left: "Finish the checks first.",
  nothing_to_send: "There's no login to send yet.",
  login_already_used: "They've already chosen their own password. They can use Forgot password if they need a new one.",
  invalid_picture: "The welcome picture couldn't be saved. Try again.",
  nothing_to_check: "This was already done. Refresh the page.",
  terms_need_more_than_money: "Add the terms that apply to every partner first.",
  partner_code_taken: "That didn't save because of a clash. Try again.",
};

export function partnerError(error, fallback) {
  const status = error?.response?.status, data = error?.response?.data, code = typeof data === "string" ? data.trim() : data?.message;
  if (MESSAGES[code]) return MESSAGES[code];
  if (status === 401) return "Please sign in again.";
  if (status === 403) return "This login can't change partners. Sign in as the super admin.";
  if (!status) return "No connection to the server. Check your internet and try again.";
  return fallback;
}

export const todayInIndia = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export function plainDate(date) {
  if (!date) return "";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export function assignmentText(link, today = todayInIndia()) {
  const role = link.relationshipType === "PRIMARY" ? "Main partner" : "Additional partner";
  if (link.status !== "ACTIVE") return [role, link.effectiveFrom && `from ${plainDate(link.effectiveFrom)}`, link.effectiveTo && `to ${plainDate(link.effectiveTo)}`].filter(Boolean).join(" ");
  const start = link.effectiveFrom && `${link.effectiveFrom > today ? "from" : "since"} ${plainDate(link.effectiveFrom)}`;
  return [role, start, link.effectiveTo && `until ${plainDate(link.effectiveTo)}`].filter(Boolean).join(" ");
}

/** Splits every open location into what this partner has and what it can still be given. */
export function locationChoices(locations, links, partnerId) {
  const mine = links.filter(link => link.status === "ACTIVE"), taken = new Set(mine.map(link => String(link.locationId)));
  const open = locations.filter(location => location.active === true && !taken.has(String(location.id)))
    .map(location => ({ ...location, otherMain: location.partnerId != null && String(location.partnerId) !== String(partnerId) ? location.partnerName || "another partner" : null }));
  return { mine, open, past: links.filter(link => link.status !== "ACTIVE") };
}

export function assignmentProblem({ type, from, to, otherMain }, today = todayInIndia()) {
  if (type === "PRIMARY" && otherMain) return `${otherMain} is already the main partner here.`;
  if (to && to < (from || today)) return "The end date must be after the start date.";
  return null;
}

const phone = /^\+?[0-9 ()-]{10,20}$/;
const RULES = [
  ["displayName", v => !v && "Enter the partner's name."],
  ["primaryContactName", v => !v && "Enter who to contact."],
  ["primaryContactPhone", v => !phone.test(v) && "Enter a valid phone number."],
  ["primaryContactEmail", v => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && "Enter a valid email address."],
  ["alternateContactPhone", v => v && !phone.test(v) && "Enter a valid phone number."],
  ["pincode", v => v && !/^\d{6}$/.test(v) && "Enter 6 digits."],
  ["gstin", v => v && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v) && "Check the GSTIN. It has 15 characters."],
  ["pan", v => v && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v) && "Check the PAN. It has 10 characters."],
  ["ifsc", v => v && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v) && "Check the IFSC. It has 11 characters."],
];

export function partnerProblem(form) {
  for (const [field, check] of RULES) { const message = check(String(form[field] ?? "").trim()); if (message) return { field, message }; }
  return null;
}

/** What to send to the server. The logo shown on screen may be a stand-in, so only the stored one goes back. */
export function partnerBody(form, saved) {
  const body = Object.fromEntries(Object.keys(EMPTY_PARTNER).map(key => [key, typeof form[key] === "string" ? form[key].trim() : form[key] ?? ""]));
  body.legalName ||= body.displayName; // The partner gives the registered name when accepting online.
  body.gstRegistered = Boolean(form.gstRegistered) || Boolean(body.gstin);
  body.logoUrl = saved?.storedLogoUrl ?? "";
  if (saved?.country) body.country = saved.country;
  if (saved?.otherRegistrationDetails) body.otherRegistrationDetails = saved.otherRegistrationDetails;
  return body;
}

export const BASES = { NET_SALES: "Amount paid, after tax and refunds", GROSS_SALES: "Menu value, before discounts" };
const BASIS_WORDS = { NET_SALES: "of the amount paid, after tax and refunds", GROSS_SALES: "of the menu value, before discounts", ELIGIBLE_SALES: "of the amount paid, after tax and refunds, without pre-orders" };
export const commissionWords = (rate, basis) => rate == null ? "No commission" : `${Number(rate)}% ${BASIS_WORDS[basis] || "of sales"}`;

export function commissionProblem(value) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter the commission, or 0 if there isn't one.";
  return /^\d{1,3}(\.\d{1,2})?$/.test(text) && Number(text) <= 100 ? null : "Enter a number from 0 to 100.";
}


/** The same picture the partner sees, as far along as they are. */
export const SCENES = { new: "plan", invited: "plan", opened: "terms", signed: "company", checked: "soon", live: "open" };

const daysLeft = (at, now) => Math.ceil((new Date(at) - now) / 86400000);
/** Turned-off partners stay out of the list and out of the Control Center count. */
export const isPartnerOn = partner => partner.status === "ACTIVE";

/** What happens next for one partner in the list, and whether it is our turn. */
export function nextStep(partner, row, now = Date.now()) {
  const who = (row?.contactName || partner.primaryContactName || "them").trim().split(/\s+/)[0], places = partner.locationCount || 0;
  if (!isPartnerOn(partner)) return { stage: "off", ours: false, text: "Turned off" };
  if (!places) return { stage: onboardingStage(row) || "new", ours: true, text: "Give them a location" };
  const stage = onboardingStage(row);
  if (!stage) return { stage: "new", ours: true, text: "Send the invitation" };
  if (stage === "live" && row.loginEmailState && row.loginEmailState !== "SENT") return { stage, ours: true, text: "Login email didn't go out. Send it again" };
  if (stage === "live") return { stage, ours: false, text: `${places} ${places === 1 ? "location" : "locations"}` };
  if (stage === "checked") return { stage, ours: false, text: "Waiting for the food court to open" };
  if (stage === "signed") { const left = (row.needed || []).filter(key => !(row.checks || []).includes(key)).length; return { stage, ours: true, text: `${left} ${left === 1 ? "detail" : "details"} to check` }; }
  if (row.suggestionsAt) return { stage, ours: true, text: "Reply to their suggestions" };
  if (row.expired) return { stage, ours: true, text: "Link expired. Send it again" };
  if (row.emailState !== "SENT") return { stage, ours: true, text: "Email didn't go out. Send it again" };
  const left = row.expiresAt ? daysLeft(row.expiresAt, now) : null;
  return { stage, ours: false, text: `Waiting for ${who} to ${stage === "opened" ? "sign" : "open it"}${left == null ? "" : left <= 1 ? ", last day" : `, ${left} days left`}` };
}

const moment = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(value));

/** The five places a partner can be, each with its own colour. */
export const STAGES = { invited: "Invited", opened: "Opened", signed: "Signed", checked: "Checked", live: "Live" };
export function onboardingStage(row) {
  if (!row) return null;
  if (row.status !== "COMPLETED") return row.openedAt ? "opened" : "invited";
  if (row.approvedAt) return "live";
  return (row.needed || []).every(key => (row.checks || []).includes(key)) ? "checked" : "signed";
}

export const CHECKS = {
  company: ["Company", "The name and address match the GST record, or their other papers"],
  signer: ["Who signed", "This person can sign for the company"],
  pan: ["PAN", "The name on the PAN matches the company"],
  bank: ["Bank account", "The name and number match the cheque"],
};

/** Where online onboarding stands, in one title and one line. */
export function onboardingState(invitation) {
  if (!invitation) return { key: "new", title: "Invite them by email", text: "They read your agreement, add their details and sign online." };
  const stage = onboardingStage(invitation);
  if (stage === "live") return { key: "live", stage, title: "The food court is open", text: `${invitation.acceptedName} signed on ${moment(invitation.acceptedAt)}` };
  if (stage === "checked") return { key: "checked", stage, title: "Ready. Waiting to open", text: `${invitation.acceptedName.split(" ")[0]} has no login yet. Send it when the food court opens.` };
  if (stage === "signed") return { key: "signed", stage, title: "Signed. Please check", text: `${invitation.acceptedName}, ${invitation.acceptedTitle ? `${invitation.acceptedTitle}, ` : ""}${moment(invitation.acceptedAt)}.` };
  if (invitation.suggestionsAt) return { key: "asked", stage, title: `${invitation.contactName.trim().split(/\s+/)[0]} suggested changes`, text: `Sent ${moment(invitation.suggestionsAt)}. They can sign after you reply.` };
  if (invitation.expired) return { key: "expired", title: "The link has expired", text: "Send a new one to continue." };
  if (invitation.emailState !== "SENT") return { key: "unsent", title: invitation.emailState === "FAILED" ? "The email didn't go out" : "The email may not have gone out", text: "Send it again, or copy the link and share it on WhatsApp." };
  const until = `Link works until ${moment(invitation.expiresAt)}.`;
  return { key: stage, stage, title: stage === "opened" ? "Opened, not signed yet" : "Invitation sent", text: stage === "opened" ? `${invitation.answeredAt ? `You replied ${moment(invitation.answeredAt)}` : `Opened ${moment(invitation.openedAt)}`}. ${until}` : `To ${invitation.email}. ${until}` };
}

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/;
export const goodEmail = value => EMAIL.test(value);
/** Emails typed or pasted with commas, semicolons, spaces or new lines between them, each once. */
export function addEmails(list, text) {
  return [...new Set([...list, ...text.split(/[,;\s]+/).map(entry => entry.toLowerCase()).filter(Boolean)])];
}

/** The details worth showing, and the names of the ones nobody has filled in. */
export function partnerFacts(partner, paid = true) {
  const address = [partner.registeredAddress, partner.city, partner.state, partner.pincode].filter(Boolean).join(", ");
  const all = [
    ["Contact", partner.primaryContactName], ["Phone", partner.primaryContactPhone, "tel:"], ["Other phone", partner.alternateContactPhone, "tel:"], ["Email", partner.primaryContactEmail, "mailto:"],
    ["Company", partner.legalName], ["Business", partner.businessType], ["Address", address],
    ["GSTIN", partner.gstin], ["PAN", partner.pan], ["TAN", partner.tan], ["FSSAI", partner.fssai],
    ["Bank", [partner.bankName, partner.maskedAccountNumber].filter(Boolean).join(", ")], ["Account name", partner.accountHolderName], ["IFSC", partner.ifsc], ["UPI", partner.upiId],
  ];
  return { filled: all.filter(([, value]) => value), missing: all.filter(([label, value]) => !value && (paid ? ["GSTIN", "PAN", "Bank", "Address"] : ["GSTIN", "Address"]).includes(label)).map(([label]) => label === "Bank" ? "bank account" : label === "Address" ? "address" : label) };
}
