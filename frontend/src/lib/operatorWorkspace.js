/** What the Food Court Operators screens show: who runs each food court, who can be invited, and where each settlement stands. */
const OPEN = ["INVITED", "SUBMITTED", "CHANGES_REQUIRED", "APPROVED"];
export const PAID = { DAILY: "Paid daily", WEEKLY: "Paid weekly", MONTHLY: "Paid monthly" };
export const KINDS = { operator: "Run by an operator", ours: "Run by Bro & Bro", unset: "Not set up yet", off: "Turned off" };

export const kindOf = place => !place.active ? "off" : place.operatingModel === "OPERATOR_MANAGED" ? "operator" : place.operatingModel === "SELF_OPERATED" ? "ours" : "unset";
export const openInvite = (place, invites) => invites.find(row => row.locationId === place.id && OPEN.includes(row.status)) || null;

/** Every food court for the invitation, with the reason when one can't be chosen. The ones that can come first. */
export function invitePlaces(places, invites) {
  return places.filter(place => place.active).map(place => {
    const kind = kindOf(place), invite = openInvite(place, invites);
    if (kind === "operator") return { place, free: false, why: "operator", text: `Already run by ${place.operatorName || "an operator"}` };
    if (invite) return { place, invite, free: false, why: "invite", text: `${invite.legalName || invite.businessName} is already invited` };
    return { place, free: true, text: KINDS[kind] };
  }).sort((a, b) => Number(b.free) - Number(a.free));
}

export const SETTLEMENT_STEPS = ["Draft", "Approved", "Requested", "Sent", "Paid"];
/** One settlement: its name and colour, how far it is, and what we do next. */
export function settlementState(draft) {
  if (draft.voidedAt) return { key: "void", label: "Cancelled", step: -1, next: "" };
  if (draft.payoutState === "CONFIRMED") return { key: "paid", label: "Paid", step: 4, next: "" };
  if (draft.payoutState === "RECORDED") return { key: "sent", label: "Sent", step: 3, next: "Check your bank statement and confirm it" };
  if (draft.payoutState === "REQUESTED") return { key: "requested", label: "To transfer", step: 2, next: "Transfer it from your bank, then enter the UTR" };
  if (draft.payoutState === "CANCELLED") return { key: "stopped", label: "Transfer stopped", step: 1, next: "Take back the approval, then make a new one" };
  if (draft.approvedAt) return { key: "approved", label: "Approved", step: 1, next: "Request the payout" };
  return { key: "draft", label: "Draft", step: 0, next: "Check it and approve" };
}
/** How the amount is made, in the order it is worked out. */
export function settlementLines(draft) {
  const approved = Boolean(draft.approvedAt), line = (label, value) => ({ label, value: -Number(value || 0) });
  return [{ label: "Sales, without GST", value: Number(draft.eligibleSales || 0) }, line("App fee", draft.appCommission), line("Space fee", draft.spaceCommission), line("Payment charges", approved ? draft.approvedGatewayCharges ?? draft.gatewayCharges : draft.gatewayCharges),
    line("Tax on our fees", draft.commissionTax), line("Tax withheld", draft.withholding), ...(approved ? [line("Refunds", draft.refundDeduction), line("Already collected by them", draft.collectionAdjustment)] : [])].filter((row, index) => index === 0 || row.value !== 0);
}
export const settlementAmount = draft => Number(draft.approvedAt ? draft.approvedAmount : draft.reviewAmount);

const shift = (date, days) => { const next = new Date(`${date}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + days); return next.toISOString().slice(0, 10); };
export function revenuePeriod(name, today) {
  if (name === "week") return { from: shift(today, -6), to: today };
  if (name === "last") { const to = shift(`${today.slice(0, 7)}-01`, -1); return { from: `${to.slice(0, 7)}-01`, to }; }
  return { from: `${today.slice(0, 7)}-01`, to: today };
}
export const periodProblem = ({ from, to }) => !from || !to ? "Choose both dates." : to < from ? "The last day can't be before the first." : (new Date(to) - new Date(from)) / 864e5 > 92 ? "Choose up to 93 days." : null;

const MESSAGES = {
  configuration_changed_refresh: "Someone changed this food court just now. Close it, open it again and check.", operator_name_exists: "An operator with this name is already here.", operator_name_required: "Enter the business name.",
  gateway_reconciliation_incomplete: "Some online payments aren't matched yet. Check them again first.", confirmed_refund_adjustment_required: "This operator has a refund to review first. Open Refunds.",
  negative_payable_requires_finance_review: "The deductions are more than the sales. Check the amounts.", refund_debt_exceeds_available_settlement: "The refunds to take back are more than this payout.", declared_fees_below_verified_gateway_fees: "The payment charges on this settlement are less than what the gateway took. Cancel it and make a new one.",
  draft_not_approvable: "This settlement has moved on. Refresh the page.", confirm_platform_funded_refund: "Confirm that Bro & Bro paid the refund.",
  operator_not_found: "This operator is no longer here. Refresh the page.", field_too_long: "One of the details is too long.", operator_and_settlement_cycle_required: "Choose the operator and how often they are paid.",
};
export const workspaceError = (error, fallback) => { const body = error?.response?.data, text = typeof body === "string" ? body : body?.message; return MESSAGES[text] || (/\s/.test(text || "") ? text : text ? `${fallback} (${text.replaceAll("_", " ")})` : fallback); };
