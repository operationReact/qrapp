import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
import { Field, Sheet, Tick, digits, money, today } from "@/components/exclusive/Parts";
import { periodProblem, revenuePeriod, workspaceError } from "@/lib/operatorWorkspace";
import { adjustRefund, OPERATORS_KEY, ratesOptions, refundsOptions, revenueOptions, saveRates } from "@/services/operating-model-service";
import { Ask, Ready } from "./Ask";
import { Settlements } from "./Settlements";

const TABS = [["settlements", "Settlements"], ["revenue", "Sales"], ["refunds", "Refunds"], ["charges", "Charges"]];

export function Money({ tab, onTab, operators, places, operator, onOperator }) {
  return <section className="fco-stack" aria-label="Money">
    <nav className="fco-sub" aria-label="Money sections">{TABS.map(([key, name]) => <button key={key} type="button" aria-current={tab === key ? "page" : undefined} aria-pressed={tab === key} onClick={() => onTab(key)}>{name}</button>)}</nav>
    {tab === "settlements" ? <Settlements key={operator} operators={operators} places={places} operator={operator} onOperator={onOperator} /> : tab === "revenue" ? <Revenue /> : tab === "refunds" ? <Refunds /> : <Charges places={places} />}
  </section>;
}
Money.propTypes = { tab: PropTypes.string.isRequired, onTab: PropTypes.func.isRequired, operators: PropTypes.array.isRequired, places: PropTypes.array.isRequired, operator: PropTypes.string, onOperator: PropTypes.func.isRequired };

/** Sales and what we keep, at every food court. */
function Revenue() {
  const [name, setName] = useState("month"), [own, setOwn] = useState(() => revenuePeriod("month", today())), period = name === "own" ? own : revenuePeriod(name, today()), problem = periodProblem(period);
  const sales = useQuery({ ...revenueOptions(period), enabled: !problem, placeholderData: keepPreviousData }), rows = sales.data || [], sum = key => rows.reduce((total, row) => total + Number(row[key]), 0), fees = sum("appCommission") + sum("spaceCommission"), left = sum("excludedOrders");
  return <><div className="xm-brands" role="group" aria-label="Period">{[["month", "This month"], ["last", "Last month"], ["week", "7 days"], ["own", "Choose dates"]].map(([key, text]) => <button key={key} type="button" aria-pressed={name === key} onClick={() => { if (key === "own") setOwn(period); setName(key); }}>{text}</button>)}</div>
    {name === "own" && <div className="xm-grid"><Field label="From" type="date" max={today()} value={own.from} onChange={event => setOwn(old => ({ ...old, from: event.target.value }))} /><Field label="To" type="date" max={today()} value={own.to} onChange={event => setOwn(old => ({ ...old, to: event.target.value }))} /></div>}
    {problem ? <p role="alert" className="xm-wrong">{problem}</p> : <Ready query={sales} what="Sales">{() => !rows.length ? <p className="xm-none"><b>No sales in these dates</b>Orders count from the day you chose who runs a food court.</p> : <>
      <div className="fco-total" aria-live="polite"><small>Sales, without GST</small><strong>{money(sum("eligibleSales"))}</strong><p>Our fees from operators: <b>{money(fees)}</b></p></div>
      <ul className="fco-cards">{rows.map(row => { const total = Number(row.eligibleSales), ours = Number(row.appCommission) + Number(row.spaceCommission), theirs = row.operatingModel === "OPERATOR_MANAGED"; return <li key={`${row.locationId}-${row.operatingModel}-${row.operatorId}`} data-kind={theirs ? "operator" : "ours"}><div className="fco-row"><span><b>{row.locationName}</b><small>{theirs ? row.operatorName : "Run by Bro & Bro"}</small></span><strong>{money(total)}<small>{row.eligibleOrders} {Number(row.eligibleOrders) === 1 ? "order" : "orders"}</small></strong></div>
        {theirs && total > 0 && <><div className="fco-bar" aria-hidden="true"><i data-part="operator" style={{ flexGrow: total - ours }} /><i data-part="app" style={{ flexGrow: Number(row.appCommission) }} /><i data-part="space" style={{ flexGrow: Number(row.spaceCommission) }} /></div><dl className="fco-legend"><div data-part="operator"><dt>Left for them</dt><dd>{money(total - ours)}</dd></div><div data-part="app"><dt>App fee</dt><dd>{money(row.appCommission)}</dd></div><div data-part="space"><dt>Space fee</dt><dd>{money(row.spaceCommission)}</dd></div></dl></>}
        {Number(row.excludedOrders) > 0 && <p>{row.excludedOrders} {Number(row.excludedOrders) === 1 ? "order isn't" : "orders aren't"} counted</p>}</li>; })}</ul>
      <details className="xm-more fco-card"><summary>What is counted</summary><p className="xm-soft">Paid orders that were delivered or completed, weren&apos;t refunded and have their GST recorded.{left > 0 && " The others need a check by hand."} Payment charges and tax are taken off later, in Settlements.</p></details></>}</Ready>}</>;
}

/** Refunds given after an operator was already paid for the order. */
function Refunds() {
  const refunds = useQuery(refundsOptions()), [open, setOpen] = useState(null);
  return <Ready query={refunds} what="Refunds">{rows => <>
    <p className="xm-soft fco-say">Refunds given after you paid the operator. Once you check one, it comes off their next payout.</p>
    {!rows.length ? <div className="xm-none"><h2>No refunds to check</h2><p>They come here by themselves.</p></div> : <ul className="fco-cards">{rows.map(row => { const done = row.deduction !== null; return <li key={row.refundId} data-state={done ? row.appliedDraftId ? "paid" : "approved" : "draft"}><div className="fco-row"><span><b>{row.operatorName}</b><small>{row.locationName}, order {row.orderId}, settlement {row.draftId}</small></span><strong>{money(row.refundAmount)}<small>GST {money(row.originalTax)}</small></strong></div>
      {done ? <p><b>{money(row.deduction)}</b> {row.appliedDraftId ? `taken off settlement ${row.appliedDraftId}` : "comes off their next payout"}</p> : <div className="fco-acts"><button type="button" className="fco-btn" data-go onClick={() => setOpen(row)}>Check refund</button></div>}</li>; })}</ul>}
    {open && <RefundSheet row={open} onClose={() => setOpen(null)} />}</>}</Ready>;
}
function RefundSheet({ row, onClose }) {
  const client = useQueryClient(), [tax, setTax] = useState(""), [reference, setReference] = useState(""), [funded, setFunded] = useState(false), high = Number(tax) > Number(row.refundAmount), ready = funded && reference.trim() && tax !== "" && !high;
  const save = useMutation({ mutationFn: () => adjustRefund(row.refundId, { taxReversal: tax, reference, platformFundedRefund: funded }), onSuccess: () => { toast.success("Refund saved"); client.invalidateQueries({ queryKey: OPERATORS_KEY }); onClose(); } });
  return <Sheet title={`Refund of ${money(row.refundAmount)}`} note={`${row.operatorName}, ${row.locationName}, order ${row.orderId}`} onClose={onClose} busy={save.isPending}><div className="xm-body">
    <Field label="GST given back" prefix="₹" inputMode="decimal" value={tax} onChange={event => setTax(digits(event.target.value))} error={high ? "It can't be more than the refund." : undefined} hint={`The order's GST was ${money(row.originalTax)}`} /><Field label="Credit note or bank reference" maxLength={200} value={reference} onChange={event => setReference(event.target.value)} />
    <Tick checked={funded} onChange={setFunded}>Bro &amp; Bro paid this refund, and the operator owes it back</Tick>
    {save.isError && <p role="alert" className="xm-wrong">{workspaceError(save.error, "It wasn't saved. Try again.")}</p>}<Ask main label="Save refund" question="Save this refund? It comes off their next payout and can't be changed." disabled={!ready} pending={save.isPending} onYes={() => save.mutate()} /></div></Sheet>;
}
RefundSheet.propTypes = { row: PropTypes.object.isRequired, onClose: PropTypes.func.isRequired };

const MARGIN = [["platformFee", "Platform fee", "Of the price before food GST"], ["revenueShare", "Revenue share", "Of the price before food GST"]], RATES = [["gatewayFee", "Payment gateway fee", "Of what a customer pays online", 20], ["gatewayTax", "GST on gateway fee", "Of the gateway fee only", 100], ["commissionTax", "GST on our margin", "Of our two fees. 0 if you don't charge it", 100]];
const percent = value => `${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;
/** The rates that every suggested price and profit is worked out with. */
function Charges({ places }) {
  const client = useQueryClient(), rates = useQuery(ratesOptions()), [edits, setEdits] = useState({}), value = key => edits[key] ?? String(rates.data?.[key] ?? ""), good = (key, max) => value(key) !== "" && Number(value(key)) >= 0 && Number(value(key)) <= max;
  const margin = Number(value("platformFee")) + Number(value("revenueShare")), changed = MARGIN.some(([key]) => key in edits), ready = RATES.every(([key, , , max]) => good(key, max)) && (!changed || (MARGIN.every(([key]) => good(key, 100)) && margin <= 100));
  // Set for one food court before the margin became a single setting.
  const odd = rates.data?.platformFee == null ? [] : places.filter(place => place.operatingModel === "OPERATOR_MANAGED" && place.platformCommission != null && (Number(place.platformCommission) !== Number(rates.data.platformFee) || Number(place.spaceCommission) !== Number(rates.data.revenueShare)));
  const numbers = list => Object.fromEntries(list.map(([key]) => [key, Number(value(key))]));
  const save = useMutation({ mutationFn: () => saveRates({ ...numbers(RATES), ...(changed && numbers(MARGIN)) }), onSuccess: saved => { client.setQueryData(ratesOptions().queryKey, saved); setEdits({}); for (const queryKey of [[...OPERATORS_KEY, "locations"], ["item-pricing"], ["item-pricing-earnings"]]) client.invalidateQueries({ queryKey }); } });
  const input = ([key, label, hint]) => <Field key={key} label={label} suffix="%" hint={hint} inputMode="decimal" required value={value(key)} onChange={event => setEdits(old => ({ ...old, [key]: digits(event.target.value) }))} />;
  return <Ready query={rates} what="Charges">{() => <form className="fco-stack" onSubmit={event => { event.preventDefault(); if (ready) save.mutate(); }}>
    <p className="xm-soft fco-say">Used to suggest prices and work out profit. Prices already on the menu don&apos;t change.</p>
    <fieldset className="fco-margin"><legend className="sr-only">Our margin in the selling price</legend><div><span><b>Our margin in the selling price</b><small>The usual share, at food courts run by an operator. Any item can have its own, in its price. Only super admins see it.</small></span><strong aria-live="polite">{percent(margin)}</strong></div>
      <div className="xm-grid">{MARGIN.map(input)}</div>{changed && margin > 100 && <p role="alert">Together they can&apos;t be more than 100%.</p>}
      {odd.map(place => <p key={place.id}>{place.name} still uses {percent(place.platformCommission)} + {percent(place.spaceCommission)}.</p>)}
      {odd.length > 0 && (changed ? <p>Save to use the same margin everywhere.</p> : <button type="button" className="fco-btn" onClick={() => setEdits(old => ({ ...old, platformFee: value("platformFee"), revenueShare: value("revenueShare") }))}>Use {percent(rates.data.platformFee)} + {percent(rates.data.revenueShare)} everywhere</button>)}</fieldset>
    <div className="fco-card fco-rates">{RATES.map(input)}</div>
    {save.isError && <p role="alert" className="xm-wrong">{workspaceError(save.error, "The charges weren't saved. Try again.")}</p>}
    <button type="submit" className="fco-btn fco-save" data-go disabled={!ready || save.isPending || !Object.keys(edits).length}>{save.isPending ? "Saving…" : save.isSuccess && !Object.keys(edits).length ? "Saved" : "Save charges"}</button></form>}</Ready>;
}
Charges.propTypes = { places: PropTypes.array.isRequired };
