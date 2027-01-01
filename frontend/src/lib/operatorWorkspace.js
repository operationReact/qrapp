/** What the Food Court Operators screens show: who runs each food court, who can be invited, and where each settlement stands. */
import { operatorState, stepOf } from "./operatorAdmin.js";

const OPEN = ["INVITED", "SUBMITTED", "CHANGES_REQUIRED", "APPROVED"];
export const KINDS = { ours: "Bro & Bro, the default operator", operator: "Other operators", off: "Turned off" };
export const DOTS = { operator: "#1f55a8", ours: "#d81d31", off: "#a59a95" };
/** Bro & Bro runs every food court that has no other operator. It is always there and can't be removed. */
export const DEFAULT_OPERATOR = { key: "o0", id: "ours", name: "Bro & Bro" };
const given = place => place.operatingModel === "OPERATOR_MANAGED";
/** Who runs a food court: an operator's id, or "ours". */
export const runnerOf = place => given(place) ? place.operatorId : DEFAULT_OPERATOR.id;

export const kindOf = place => !place.active ? "off" : given(place) ? "operator" : "ours";
export const openInvite = (place, invites) => invites.find(row => row.locationId === place.id && OPEN.includes(row.status)) || null;

/** The food courts that can be offered to someone new: open, run by nobody else, and not in another invitation. */
export const freePlaces = (places, invites) => places.filter(place => kindOf(place) === "ours" && !openInvite(place, invites));

const nameOf = row => row.legalName || row.businessName, TONES = { signed: "check", off: "removed" };
/** One list of everyone: operators, people on their way in, and the ones who left. */
export function everyone(operators, places, invites, now) {
  const theirs = operators.map(row => {
    const courts = places.filter(place => place.operatingModel === "OPERATOR_MANAGED" && place.operatorId === row.id), papers = invites.find(item => item.status === "ACTIVE" && item.operatorId === row.id) || null;
    return { key: `o${row.id}`, id: row.id, name: row.legalName, contact: row.contactName, phone: row.contactPhone, courts, papers, hasRecords: row.hasRecords, group: row.removedAt ? "removed" : "live", tone: row.removedAt ? "removed" : "live", label: row.removedAt ? "Removed" : "Live", ours: false,
      where: row.removedAt ? "Records kept" : courts.map(place => place.name).join(", ") || "No food court linked" };
  });
  const joining = invites.filter(row => row.status !== "ACTIVE").map(row => {
    const state = operatorState(row, now), gone = row.status === "REVOKED";
    return { key: `i${row.id}`, invite: row, papers: row, name: nameOf(row), contact: row.contactName, phone: row.phone, courts: [], group: gone ? "removed" : "joining", tone: TONES[state.stage] || state.stage, label: state.stage === "signed" ? "To check" : state.label, step: stepOf(state.stage) + 1, text: state.text, ours: state.ours, signed: state.stage === "signed", where: row.locationName };
  });
  const courts = places.filter(place => !given(place));
  return [{ ...DEFAULT_OPERATOR, isDefault: true, courts, papers: null, group: "live", tone: "live", label: "Default", ours: false, where: courts.map(place => place.name).join(", ") || "Every food court has another operator" }, ...theirs, ...joining];
}
export const findPeople = (rows, words) => { const text = words.trim().toLowerCase(); return rows.filter(row => [row.name, row.contact, row.phone, row.where].some(value => String(value || "").toLowerCase().includes(text))); };

/** What changes when a food court goes to someone else (`to` is an operator's id, or "ours"), said before it is saved. */
export function handOver(place, to, { operators, places, invites, owed }) {
  const old = place.operatingModel === "OPERATOR_MANAGED" && operators.find(row => row.id === place.operatorId), next = operators.find(row => row.id === to), invite = openInvite(place, invites), out = [];
  if (next) out.push(`${next.legalName} can sign in and run ${place.name}.`);
  if (to === "ours") out.push(`Bro & Bro is the operator of ${place.name} again.`);
  if (old) {
    const others = places.some(row => row.id !== place.id && row.operatingModel === "OPERATOR_MANAGED" && row.operatorId === old.id), left = owed(old.id);
    out.push(others ? `${old.legalName} loses this food court only. Their others stay.` : `${old.legalName} can't sign in to it any more, but stays in your list.`);
    if (left > 0) out.push(`${rupees(left)} you owe ${old.legalName} stays in Settlements.`);
  }
  if (invite) out.push(`The invitation to ${nameOf(invite)} is cancelled.`);
  return [...out, "Orders already placed don't change."];
}
/** What removing an operator does. */
export function removal(person, owed) {
  return [person.hasRecords ? "They have past orders or records, so those, payouts and the agreement are kept." : "They never had an order, so they are deleted completely, with their agreement.", "All their logins stop working.",
    ...(owed > 0 ? [`${rupees(owed)} is still to be paid. It stays in Settlements.`] : []), ...(person.hasRecords ? ["You can bring them back from Removed."] : [])];
}
export const rupees = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(Number(value) || 0);

/** One payout: its name and colour, how far it is, and what we do next. */
export function settlementState(draft) {
  if (draft.voidedAt) return { key: "void", tone: "removed", label: "Cancelled", step: 0, next: "" };
  if (draft.payoutState === "CONFIRMED") return { key: "paid", tone: "live", label: "Paid", step: 5, next: "All done." };
  if (draft.payoutState === "RECORDED") return { key: "sent", tone: "opened", label: "Sent", step: 4, next: "Confirm it once your bank statement shows it." };
  if (draft.payoutState === "REQUESTED") return { key: "requested", tone: "fix", label: "To transfer", step: 3, next: "Enter the UTR after you send it." };
  if (draft.payoutState === "CANCELLED") return { key: "stopped", tone: "expired", label: "Transfer stopped", step: 2, next: "Take back the approval, then make a new payout." };
  if (draft.approvedAt) return { key: "approved", tone: "invited", label: "Approved", step: 2, next: "Next, make the transfer from your bank." };
  return { key: "draft", tone: "check", label: "To check", step: 1, next: "Check the amounts, then approve." };
}
export const isOpen = draft => !["paid", "void"].includes(settlementState(draft).key);
export const settlementAmount = draft => Number(draft.approvedAt ? draft.approvedAmount : draft.reviewAmount);
export const owedTo = (drafts, operatorId) => drafts.filter(draft => draft.operatorId === operatorId && isOpen(draft)).reduce((sum, draft) => sum + settlementAmount(draft), 0);

const count = value => `${value} ${Number(value) === 1 ? "order" : "orders"}`;
/** How a payout is made up, and where each amount comes from. Every line but the first adds up to what is paid. */
export function payoutLines(draft) {
  const n = key => Number(draft[key] || 0), agreed = n("approvedPayoutOrders"), others = Number(draft.orders) - agreed, approved = Boolean(draft.approvedAt), left = Math.round((n("eligibleSales") - n("appCommission") - n("spaceCommission") - n("approvedPayout")) * 100) / 100;
  const less = [["Payment charges", "The gateway fee on those other orders", approved && draft.approvedGatewayCharges != null ? n("approvedGatewayCharges") : n("gatewayCharges")], ["Tax on our fees", "GST on our fees for those other orders", n("commissionTax")], ["Tax withheld", "Kept back for the tax department", n("withholding")], ["Refund", "Given after an earlier payout", approved ? n("refundDeduction") : 0], ["Already with them", "Money they collected themselves", approved ? n("collectionAdjustment") : 0]].filter(([, , value]) => value);
  return [{ label: "Sales, without GST", from: `${count(draft.orders)}. For your information, not in the sum`, value: n("eligibleSales"), info: true },
    ...(agreed ? [{ label: "Approved payout", from: "Making cost plus profit on each item sold", value: n("approvedPayout") }] : []),
    ...(others ? [{ label: "Other orders", from: `${count(others)} with an item not approved yet: sales less our fees`, value: left }] : []),
    ...less.map(([label, from, value]) => ({ label, from, value: -value })),
    { label: approved ? "Approved to pay" : "To pay", from: less.length ? "After the amounts taken off" : agreed && !others ? "The full approved payout" : "Everything added up", value: settlementAmount(draft), total: true }];
}

const shift = (date, days) => { const next = new Date(`${date}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + days); return next.toISOString().slice(0, 10); };
/** Up to yesterday: today's orders are not settled by the gateway yet. */
export const payoutPeriod = today => { const to = shift(today, -1); return { from: `${to.slice(0, 7)}-01`, to }; };
export const periodProblem = ({ from, to }) => !from || !to ? "Choose both dates." : to < from ? "The last day can't be before the first." : (new Date(to) - new Date(from)) / 864e5 > 92 ? "Choose up to 93 days." : null;

const MESSAGES = {
  configuration_changed_refresh: "Someone changed this food court just now. Close it, open it again and check.", operator_name_exists: "An operator with this name is already here.", operator_name_required: "Enter the business name.",
  gateway_reconciliation_incomplete: "Some online payments aren't matched yet. Check them again first.", confirmed_refund_adjustment_required: "This operator has a refund to check first. You find it below the payouts.",
  negative_payable_requires_finance_review: "The deductions are more than the sales. Check the amounts.", refund_debt_exceeds_available_settlement: "The refunds to take back are more than this payout.", declared_fees_below_verified_gateway_fees: "The payment charges on this settlement are less than what the gateway took. Cancel it and make a new one.",
  verified_payout_bank_account_required: "Verify their bank account first, on the operator's page.", no_unallocated_eligible_orders: "Nothing to pay in these dates. Every finished order is already in a payout.",
  draft_not_approvable: "This settlement has moved on. Refresh the page.", confirm_platform_funded_refund: "Confirm that Bro & Bro paid the refund.",
  operator_not_found: "This operator is no longer here. Refresh the page.", field_too_long: "One of the details is too long.", operator_and_settlement_cycle_required: "Choose the operator and how often they are paid.",
};
export const workspaceError = (error, fallback) => { const body = error?.response?.data, text = typeof body === "string" ? body : body?.message; return MESSAGES[text] || (/\s/.test(text || "") ? text : text ? `${fallback} (${text.replaceAll("_", " ")})` : fallback); };
