import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { today } from "@/components/admin/ExpenseBills";
import { isOpen, payoutLines, payoutPeriod, periodProblem, rupees, settlementAmount, settlementState, workspaceError } from "@/lib/operatorWorkspace";
import { adjustRefund, foodCourtsOptions, makeSettlement, OPERATORS_KEY, operatorsOptions, refundsOptions, settlementFinanceOptions, settlementLinesOptions, settlementsOptions, settlementStep, voidSettlement } from "@/services/operating-model-service";
import { Ask, Check, Chips, Field, Go, Picks, Ready, Sheet, Steps } from "./Parts";
import { useNumber } from "./Sheets";

const digits = value => value.replace(/[^\d.]/g, ""), orders = count => `${count} ${Number(count) === 1 ? "order" : "orders"}`, action = PropTypes.func.isRequired, one = PropTypes.object.isRequired, many = PropTypes.array.isRequired;
const day = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${String(value).slice(0, 10)}T00:00:00Z`)), when = draft => String(draft.periodFrom).slice(0, 10) === String(draft.periodTo).slice(0, 10) ? day(draft.periodFrom) : `${day(draft.periodFrom)} to ${day(draft.periodTo)}`;
const FILTERS = [["all", "All", draft => settlementState(draft).key !== "void"], ["todo", "To do", isOpen], ["paid", "Paid", draft => settlementState(draft).key === "paid"], ["void", "Cancelled", draft => settlementState(draft).key === "void"]];

/** What we pay the operators: every payout, from the first check to money in their bank. */
export function Payouts({ operator, onEveryone }) {
  const query = useQuery(settlementsOptions()), operators = useQuery(operatorsOptions()), places = useQuery(foodCourtsOptions()), [filter, setFilter] = useState("all"), [open, setOpen] = useState(null), [making, setMaking] = useState(false), name = operators.data?.find(row => row.id === operator)?.legalName;
  return <Ready query={query} what="Payouts">{all => { const mine = all.filter(draft => !operator || draft.operatorId === operator), rows = mine.filter(FILTERS.find(([key]) => key === filter)[2]), current = all.find(draft => draft.id === open), chips = FILTERS.map(([key, text, test]) => [key, text, mine.filter(test).length]).filter(([key, , count]) => key !== "void" || count); return <>
    <section className="fco-sum" aria-label="To pay operators"><small>To pay {name || "operators"}</small><strong>{rupees(mine.filter(isOpen).reduce((sum, draft) => sum + settlementAmount(draft), 0))}</strong></section>
    {operator && <button type="button" className="fco-link" onClick={onEveryone}>Only {name || "this operator"}. Show everyone<XIcon weight="bold" aria-hidden="true" /></button>}
    <Chips label="Show payouts" value={filter} options={chips} onChange={setFilter} />
    {!rows.length ? <div className="fco-card fco-none"><b>{mine.length ? "Nothing here" : "No payouts yet"}</b></div>
      : <div className="fco-card">{rows.map(draft => { const state = settlementState(draft); return <button key={draft.id} type="button" className="fco-row" onClick={() => setOpen(draft.id)}><span><b>{draft.operatorName}</b><small>{draft.locationName}</small><small>{when(draft)}, {orders(draft.orders)}</small></span><strong>{rupees(settlementAmount(draft))}<i className="fco-pill" data-tone={state.tone}>{state.label}</i></strong></button>; })}</div>}
    {operators.data?.length > 0 && places.isSuccess && <button type="button" className="fco-btn" onClick={() => setMaking(true)}><PlusIcon weight="bold" aria-hidden="true" />New payout</button>}
    <Refunds operator={operator} />
    {making && <NewPayout operators={operators.data} places={places.data} operator={operator} onMade={id => { setFilter("all"); setOpen(id); }} onClose={() => setMaking(false)} />}
    {current && <Payout key={current.id} draft={current} onClose={() => setOpen(null)} />}</>; }}</Ready>;
}
Payouts.propTypes = { operator: PropTypes.number, onEveryone: action };

const Rupees = ({ value, onChange, ...more }) => <Field prefix="₹" inputMode="decimal" value={value} onChange={event => onChange(digits(event.target.value))} {...more} />;
Rupees.propTypes = { value: PropTypes.string.isRequired, onChange: action };

/** Gathers the finished orders that are in no payout yet. No money moves. */
function NewPayout({ operators, places, operator, onMade, onClose }) {
  const client = useQueryClient(), active = operators.filter(row => !row.removedAt || row.hasRecords), theirs = id => places.filter(place => place.operatorId === id && place.operatingModel === "OPERATOR_MANAGED"), first = id => theirs(id).length === 1 ? theirs(id)[0].id : null, start = operator || (active.length === 1 ? active[0].id : null);
  const [form, setForm] = useState(() => ({ operatorId: start, locationId: first(start), ...payoutPeriod(today()), gatewayCharges: "", commissionTax: "", withholding: "", reconciliationReference: "" })), [every, setEvery] = useState(false), change = patch => setForm(old => ({ ...old, ...patch })), own = theirs(form.operatorId), shown = every || !own.length ? places : own;
  const problem = periodProblem(form), ready = form.operatorId && form.locationId && !problem && ["gatewayCharges", "commissionTax", "withholding"].every(key => form[key] !== "") && form.reconciliationReference.trim();
  const save = useMutation({ mutationFn: () => makeSettlement(form), onSuccess: async made => { await client.invalidateQueries({ queryKey: settlementsOptions().queryKey }); toast.success("Payout made. Check it next"); onClose(); onMade(made.id); } });
  return <Sheet title="New payout" note="Who do you want to pay?" onClose={onClose} busy={save.isPending} onSubmit={() => ready && save.mutate()} footer={<Go disabled={!ready} pending={save.isPending}>Make payout</Go>}>
    <Picks label="Operator" value={form.operatorId} onChange={id => { setEvery(false); change({ operatorId: id, locationId: first(id) }); }} options={active.map(row => ({ id: row.id, name: row.legalName, text: row.removedAt ? "Removed" : theirs(row.id).map(place => place.name).join(", ") || "No food court linked" }))} />
    {form.operatorId && <><b>Orders at</b><Chips label="Food court" value={form.locationId ? String(form.locationId) : null} onChange={id => change({ locationId: Number(id) })} options={shown.map(place => [String(place.id), place.name])} />{!every && own.length > 0 && own.length < places.length && <button type="button" className="fco-link" onClick={() => setEvery(true)}>They ran another food court before</button>}
      <div className="fco-grid"><Field label="From" type="date" max={today()} value={form.from} onChange={event => change({ from: event.target.value })} /><Field label="To" type="date" min={form.from} max={today()} value={form.to} onChange={event => change({ to: event.target.value })} />
        <Rupees label="Payment charges" hint="With GST" value={form.gatewayCharges} onChange={value => change({ gatewayCharges: value })} /><Rupees label="Tax on our fees" hint="GST we charge them" value={form.commissionTax} onChange={value => change({ commissionTax: value })} /></div>{problem && <p role="alert" className="fco-wrong">{problem}</p>}
      <Rupees label="Tax withheld" hint="Enter 0 if there is none" value={form.withholding} onChange={value => change({ withholding: value })} /><Field label="Reconciliation reference" maxLength={200} value={form.reconciliationReference} onChange={event => change({ reconciliationReference: event.target.value })} />
      <p className="fco-note">Orders with only approved items pay the full approved payout. The charges and tax here come off other orders only.</p></>}
    {save.isError && <p role="alert" className="fco-wrong">{workspaceError(save.error, "It wasn't made. Try again.")}</p>}</Sheet>;
}
NewPayout.propTypes = { operators: many, places: many, operator: PropTypes.number, onMade: action, onClose: action };

function Payout({ draft, onClose }) {
  const client = useQueryClient(), finance = useQuery(settlementFinanceOptions(draft.id)), lines = useQuery(settlementLinesOptions(draft.id)), state = settlementState(draft), gateway = finance.data?.gateway, payout = finance.data?.payout?.[0], bank = finance.data?.beneficiary?.[0], amount = settlementAmount(draft);
  const [reference, setReference] = useState(""), [collected, setCollected] = useState("0"), [checked, setChecked] = useState(false), [actual, setActual] = useState(""), given = reference.trim().length > 0, exact = actual !== "" && Number(actual) === amount, matched = gateway && Number(gateway.gatewayOrders) === Number(gateway.matchedOrders);
  const refresh = () => { setReference(""); setChecked(false); setActual(""); client.invalidateQueries({ queryKey: OPERATORS_KEY }); };
  const step = useMutation({ mutationFn: ([name, body]) => settlementStep(draft.id, name, body), onSuccess: () => { toast.success("Saved"); refresh(); } }), cancel = useMutation({ mutationFn: () => voidSettlement(draft.id), onSuccess: () => { toast.success("Payout cancelled"); refresh(); onClose(); } }), busy = step.isPending || cancel.isPending, run = (name, body) => step.mutate([name, body]);
  const ref = label => <Field label={label} maxLength={200} value={reference} onChange={event => setReference(event.target.value)} />, sent = <Rupees label="Amount transferred" value={actual} onChange={setActual} error={actual !== "" && !exact ? `It must be exactly ${rupees(amount)}.` : undefined} />;
  return <Sheet title={rupees(amount)} note={`${draft.operatorName}, ${draft.locationName}. Orders of ${when(draft)}`} onClose={onClose} busy={busy}>
    <div data-tone={state.tone} style={{ display: "grid", gap: 8 }}><i className="fco-pill" style={{ justifySelf: "start" }}>{state.label}</i>{state.step > 0 && <Steps at={state.step} label={state.label} />}</div>
    <dl className="fco-card fco-facts fco-lines">{payoutLines(draft).map(row => <div key={row.label}><dt>{row.label}<small>{row.from}</small></dt><dd>{row.value < 0 ? `− ${rupees(-row.value)}` : rupees(row.value)}</dd></div>)}</dl>
    {state.next && <p>{state.next}</p>}
    {finance.isError ? <p role="alert" className="fco-wrong">The payment status couldn&apos;t be loaded. <button type="button" className="fco-link" onClick={() => finance.refetch()}>Try again</button></p> : gateway && state.key !== "void" && <div className="fco-card"><div className="fco-row"><span><b>{matched ? "Online payments matched" : "Online payments not matched yet"}</b><small>{gateway.matchedOrders} of {gateway.gatewayOrders} matched, {rupees(gateway.gatewayFees)} in charges{Number(gateway.otherOrders) > 0 && `. ${orders(gateway.otherOrders)} paid by wallet or at the counter`}</small></span>{state.key === "draft" && <button type="button" className="fco-btn" disabled={busy} onClick={() => run("reconcile")}>Check again</button>}</div></div>}

    {state.key === "draft" && <><Rupees label="Already collected by the operator" hint="Money they took themselves, and any other checked deduction" value={collected} onChange={setCollected} />{ref("Approval reference")}<Check checked={checked} onChange={setChecked}>I&apos;ve checked the bank receipts, money collected, tax and charges</Check>
      <Ask main label="Approve payout" question={`Approve this payout for ${draft.operatorName}? The amounts are then fixed.`} disabled={!checked || !given || !matched || collected === ""} pending={busy} onYes={() => run("approve", { collectionAdjustment: collected, reference, collectionsReconciled: checked })} />{gateway && !matched && <p className="fco-soft">Every online payment must be matched first.</p>}<Ask label="Cancel payout" question="Cancel this payout? Its orders can go into a new one." yes="Cancel it" no="Keep it" pending={busy} onYes={() => cancel.mutate()} /></>}
    {draft.approvedAt && !["void", "paid"].includes(state.key) && finance.isSuccess && <Bank bank={bank} />}
    {state.key === "approved" && <Ask main label="I am transferring it now" question={`Start a transfer of ${rupees(amount)}? You make it from your bank.`} yes="Yes, start" disabled={!bank?.verifiedAt} pending={busy} onYes={() => run("request-payout")} />}
    {state.key === "requested" && <>{sent}{ref("UTR of the transfer")}<Ask main label="Save transfer" question={`Did you already send ${rupees(amount)} from your bank?`} yes="Yes, save it" disabled={!given || !exact} pending={busy} onYes={() => run("record-payout", { reference, amount: actual })} /><Ask label="I didn't transfer it" question="No money was sent? Write the reason in the UTR box, then stop this transfer." yes="Stop it" disabled={!given} pending={busy} onYes={() => run("cancel-request", { reference })} /></>}
    {state.key === "sent" && <>{sent}{ref("Bank statement reference")}<Ask main label="Confirm it is paid" question={`Does your bank statement show ${rupees(amount)} paid to ${draft.operatorName}?`} yes="Yes, it's paid" disabled={!given || !exact} pending={busy} onYes={() => run("confirm-payout", { reference, amount: actual })} /></>}
    {(step.isError || cancel.isError) && <p role="alert" className="fco-wrong">{workspaceError(step.error || cancel.error, "It wasn't saved. Try again.")}</p>}
    {["approved", "stopped"].includes(state.key) && <details className="fco-more"><summary>Take back the approval</summary><div>{ref("Why, or a reference")}<Ask label="Take it back" question="Take back the approval and cancel this unpaid payout?" disabled={!given} pending={busy} onYes={() => run("revoke", { reference })} /></div></details>}
    <details className="fco-more"><summary>{orders(draft.orders)}</summary><div><Ready query={lines} what="Orders">{rows => <ul className="fco-picks">{rows.map(row => <li key={row.orderId}><b>{row.orderNumber || `Order ${row.orderId}`}</b><b>{rupees(row.eligibleSales)}</b><small>{row.operatorCredit != null ? `Approved payout ${rupees(row.operatorCredit)}` : `Our fees ${rupees(Number(row.appCommission) + Number(row.spaceCommission))}`}</small>{row.requiresReconciliation && <p role="alert" className="fco-wrong">This order changed after the payout was made. Check it before paying.</p>}</li>)}</ul>}</Ready></div></details>
    <details className="fco-more"><summary>References and history</summary><div><p className="fco-soft">Payout {draft.id}. GST collected from customers: {rupees(draft.customerTax)}. Reference: {draft.reconciliationReference}{draft.approvedAt && `. Approved by ${draft.approvedBy}`}{payout?.bankReference && `. UTR ${payout.bankReference}`}</p>
      {finance.data?.audit?.length > 0 && <ul className="fco-picks">{finance.data.audit.map((row, index) => <li key={index}><b>{row.action.replaceAll("_", " ").toLowerCase()}</b><small>{row.actor}, {new Date(row.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}{row.reference && `, ${row.reference}`}</small></li>)}</ul>}</div></details></Sheet>;
}
Payout.propTypes = { draft: one, onClose: action };

function Bank({ bank }) {
  const { number, button } = useNumber(bank?.onboardingId);
  if (!bank) return <p className="fco-note"><b>No bank account yet</b>Add and verify it on the operator&apos;s page, under Business and bank.</p>;
  return <><dl className="fco-card fco-facts"><div><dt>Account holder</dt><dd>{bank.accountHolder}</dd></div><div><dt>Bank</dt><dd>{bank.bankName}, {bank.ifsc}</dd></div><div><dt>Account number</dt><dd>{number || `Ending ${bank.bankLast4}`}</dd></div></dl>{bank.verifiedAt ? button : <p className="fco-wrong">Not verified yet. Verify it on the operator&apos;s page, under Business and bank.</p>}</>;
}
Bank.propTypes = { bank: PropTypes.object };

/** Refunds given after an operator was already paid for the order. */
function Refunds({ operator }) {
  const refunds = useQuery(refundsOptions()), [open, setOpen] = useState(null);
  if (refunds.isPending) return null;
  return <Ready query={refunds} what="Refunds">{all => { const rows = all.filter(row => !operator || row.operatorId === operator), waiting = rows.filter(row => row.deduction === null), done = rows.filter(row => row.deduction !== null); return <>
    {waiting.length > 0 && <><h2>Refunds to check <span>{waiting.length}</span></h2><div className="fco-card">{waiting.map(row => <button key={row.refundId} type="button" className="fco-row" onClick={() => setOpen(row)}><span><b>{row.operatorName}</b><small>{row.locationName}, order {row.orderId}. Refunded after we paid them</small></span><strong>{rupees(row.refundAmount)}<i className="fco-pill" data-tone="check">Check</i></strong></button>)}</div></>}
    {done.length > 0 && <details className="fco-more"><summary>Refunds already checked ({done.length})</summary><div><ul className="fco-picks">{done.map(row => <li key={row.refundId}><b>{row.operatorName}</b><b>{rupees(row.deduction)}</b><small>Order {row.orderId}. {row.appliedDraftId ? `Taken off payout ${row.appliedDraftId}` : "Comes off their next payout"}</small></li>)}</ul></div></details>}
    {open && <RefundSheet row={open} onClose={() => setOpen(null)} />}</>; }}</Ready>;
}
Refunds.propTypes = { operator: PropTypes.number };
function RefundSheet({ row, onClose }) {
  const client = useQueryClient(), [tax, setTax] = useState(""), [reference, setReference] = useState(""), [funded, setFunded] = useState(false), high = Number(tax) > Number(row.refundAmount), ready = funded && reference.trim() && tax !== "" && !high;
  const save = useMutation({ mutationFn: () => adjustRefund(row.refundId, { taxReversal: tax, reference, platformFundedRefund: funded }), onSuccess: () => { toast.success("Refund saved"); client.invalidateQueries({ queryKey: OPERATORS_KEY }); onClose(); } });
  return <Sheet title={`Refund of ${rupees(row.refundAmount)}`} note={`${row.operatorName}, ${row.locationName}, order ${row.orderId}, payout ${row.draftId}`} onClose={onClose} busy={save.isPending}>
    <Rupees label="GST given back" value={tax} onChange={setTax} error={high ? "It can't be more than the refund." : undefined} hint={`The order's GST was ${rupees(row.originalTax)}`} /><Field label="Credit note or bank reference" maxLength={200} value={reference} onChange={event => setReference(event.target.value)} />
    <Check checked={funded} onChange={setFunded}>Bro &amp; Bro paid this refund, and the operator owes it back</Check>
    {save.isError && <p role="alert" className="fco-wrong">{workspaceError(save.error, "It wasn't saved. Try again.")}</p>}<Ask main label="Save refund" question="Save this refund? It comes off their next payout and can't be changed." yes="Yes, save it" disabled={!ready} pending={save.isPending} onYes={() => save.mutate()} /></Sheet>;
}
RefundSheet.propTypes = { row: one, onClose: action };
