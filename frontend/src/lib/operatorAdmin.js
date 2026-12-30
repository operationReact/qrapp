import { onboardingError } from "./partnerOnboarding.js";

const MESSAGES = {
  operator_terms_required: "Read and sign the operator agreement first.",
  operator_and_settlement_cycle_required: "Choose how often they are paid.",
  phone_already_registered_contact_super_admin: "This WhatsApp number already has an account. Use another number.",
  existing_onboarding_revoke_or_reissue: "This food court already has an open invitation. Send that one again, or cancel it.",
  food_court_already_has_operator: "This food court already has an operator.", food_court_inactive_or_missing: "This food court is turned off.",
  invalid_email: "Check the email address.", invalid_phone: "Enter a valid Indian mobile number.", invalid_cc: "Check the copied emails.", too_many_cc: "Copy up to 10 people.",
  verify_payout_bank_account_first: "Verify the bank account first.", agreement_not_signed: "They haven't signed the agreement yet.",
  location_configuration_changed_reissue: "The food court's settings changed after this invitation. Cancel it and invite them again.",
  required_information_missing: "Something is missing. Check the details.", invalid_or_mismatched_account_number: "The account numbers don't match.",
  cancel_unsigned_agreement_before_changing_application: "Cancel the open paper agreement in Agreement Management first.",
  approval_must_match_executed_agreement: "The rates must match the signed paper agreement.", verified_executed_agreement_required: "Record the signed paper agreement in Agreement Management first.",
  payout_pending_bank_update_blocked: "A payout is waiting. Finish it before changing the bank account.",
  answer_suggestions_first: "Reply to their suggestions first.", nothing_to_answer: "They took their suggestions back. Refresh the page.", answer_every_suggestion: "Reply to every suggestion.",
  wording_not_changed: "Change the wording to match what you agreed.", numbered_line_in_wording: "A line in your wording starts with a number, like a new part. Start it with \"- \" instead.", signature_confirmation_required: "Tick the box to sign the new wording.",
  unsupported_pdf_character_use_latin_script: "Use plain English letters and marks in the wording.",
  link_not_reissuable: "This one has moved on. Refresh the page.", application_not_submitted: "This one has moved on. Refresh the page.",
};
export const inviteError = (error, fallback) => { const code = error?.response?.data?.message; return MESSAGES[code] || (/\s/.test(code || "") ? code : onboardingError(error, fallback)); };

export const STAGES = { invited: "Invited", opened: "Opened", signed: "Signed", approved: "Approved", live: "Live" };
export const CYCLES = { DAILY: "Daily", WEEKLY: "Weekly", MONTHLY: "Monthly" };
export const EMPTY_INVITE = { locationId: "", businessName: "", contactName: "", email: "", phone: "", settlementCycle: "DAILY", validityDays: "7" };
const moment = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(value));

/** Where one operator stands: a stage with its own colour, one line, and whether it is our turn. */
export function operatorState(row, now = Date.now()) {
  const first = (row.contactName || "They").trim().split(/\s+/)[0], ended = at => Boolean(at) && new Date(at) <= now, lost = row.emailStatus && !["EMAIL_ACCEPTED", "EMAIL_ATTEMPTED"].includes(row.emailStatus);
  if (row.status === "REVOKED") return { stage: "off", label: "Cancelled", ours: false, text: "The link no longer works" };
  if (row.status === "ACTIVE") return { stage: "live", label: STAGES.live, ours: false, text: row.activatedAt ? `Running since ${moment(row.activatedAt)}` : "Running the food court" };
  if (row.status === "APPROVED") return ended(row.activationExpiresAt) ? { stage: "approved", label: STAGES.approved, ours: true, text: "The password link has expired. Send it again" }
    : { stage: "approved", label: STAGES.approved, ours: Boolean(lost), text: lost ? "The email didn't go out. Send it again" : `Waiting for ${first} to set a password` };
  if (row.status === "SUBMITTED") return { stage: "signed", label: row.online ? STAGES.signed : "Applied", ours: true, text: row.online ? `${row.signerName || first} signed ${row.signedAt ? moment(row.signedAt) : ""}. Check and approve`.replace(" .", ".") : "Applied before online signing. Check the details" };
  if (row.suggestionsAt) return { stage: "asked", label: "Suggestions", ours: true, text: `${first} suggested changes to the agreement. Reply, so they can sign` };
  if (ended(row.inviteExpiresAt)) return { stage: "expired", label: "Expired", ours: true, text: "The link has expired. Send it again" };
  if (!row.online) return { stage: "expired", label: "Old link", ours: true, text: "Send it again so they can sign online" };
  if (lost) return { stage: "invited", label: STAGES.invited, ours: true, text: "The email didn't go out. Send it again" };
  if (row.answeredAt && !row.openedAt) return { stage: "invited", label: "Replied", ours: false, text: `You replied. Waiting for ${first} to read it and sign` };
  if (row.status === "CHANGES_REQUIRED") return { stage: "fix", label: "Correcting", ours: false, text: `Waiting for ${first} to correct: ${row.reviewNote}` };
  const until = `Link works until ${moment(row.inviteExpiresAt)}`;
  return row.openedAt ? { stage: "opened", label: STAGES.opened, ours: false, text: `Opened ${moment(row.openedAt)}, not signed yet. ${until}` } : { stage: "invited", label: STAGES.invited, ours: false, text: `Waiting for ${first} to open it. ${until}` };
}
/** How far along the five steps, counted from 0; -1 when it was cancelled. */
export const stepOf = stage => ({ invited: 0, expired: 0, opened: 1, asked: 1, fix: 1, signed: 2, approved: 3, live: 4 })[stage] ?? -1;

export function inviteProblem(form) {
  if (!form.locationId) return { field: "locationId", message: "Choose the food court." };
  if (!form.businessName.trim()) return { field: "businessName", message: "Enter the business name." };
  if (!form.contactName.trim()) return { field: "contactName", message: "Enter the contact person." };
  if (form.phone.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").length !== 10) return { field: "phone", message: "Enter a 10-digit mobile number." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return { field: "email", message: "Check the email address." };
  return null;
}
export const linkFor = (token, activate) => `https://broandbro.in/operator-onboarding#mode=${activate ? "activate" : "apply"}&token=${encodeURIComponent(token)}`;
export const whatsAppLink = (phone, text) => `https://wa.me/${String(phone || "").replace(/\D/g, "").replace(/^([6-9]\d{9})$/, "91$1")}?text=${encodeURIComponent(text)}`;

/** Signed before today's wording, which asks for realistic costs and has realistic examples. */
export const outdated = terms => Boolean(terms?.signerName) && !/Realistic Making Cost/i.test(terms.body || "");
