import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { partyName, sceneOf } from "@/lib/celebrations";
import { BID_STATUS, bidName, givenBid, pricedBids, priceNumber, reached, replyTimes } from "@/lib/partyBids";
import { dayOf, rupees, totalOf } from "@/lib/partyOrders";
import { partyOperatorsOptions } from "@/query/options/party-orders";
import { askPartyOperators, givePartyToOperator, recordOperatorPayment, takePartyBack } from "@/services/party-order-service";
import PartyProfit from "./PartyProfit";

const digits = (value) => value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
const REFRESH = ["party-orders", "party-bids"];

/** Who cooks this party: ask operators for a price, give it to one of them, and later record their payment. */
export default function OperatorSheet({ order, bids, onClose }) {
  const client = useQueryClient(), day = dayOf(order), given = givenBid(bids);
  const [error, setError] = useState("");
  const act = useMutation({ mutationFn: ({ run }) => run(), onSuccess: (_, { done, stay }) => { REFRESH.forEach((key) => client.invalidateQueries({ queryKey: [key] })); toast.success(done, { position: "top-center" }); if (!stay) onClose(); },
    onError: (failed) => { REFRESH.forEach((key) => client.invalidateQueries({ queryKey: [key] })); setError(failed?.response?.data?.message || "That didn’t save. Please try again."); } });
  const go = (action) => { setError(""); act.mutate(action); };
  // The price the customer knows; before there is one, their budget is the best guide.
  const total = totalOf(order) ?? (Number(order.quotedTotal) || null), budget = Number(order.budgetAmount) || null;
  const against = total ? { price: total, priceName: "Customer pays" } : budget ? { price: budget, priceName: "Customer’s budget" } : null;
  const shared = { order, bids, against, busy: act.isPending, go, setError };
  return <Dialog open onOpenChange={(open) => { if (!open && !act.isPending) onClose(); }}><DialogContent className="pr-dialog po-dialog" data-event={sceneOf(order.eventType)}>
    <div className="pr-body"><DialogTitle>{given ? bidName(given) : "Give to an operator"}</DialogTitle>
      <DialogDescription>{partyName(order.eventType)} for {order.numberOfPeople}{day ? ` on ${day.short}` : ""}</DialogDescription>
      {error && <p className="pr-error" role="alert">{error}</p>}
      {given ? <Given key={given.status} bid={given} {...shared} /> : <Choose {...shared} />}
    </div></DialogContent></Dialog>;
}
OperatorSheet.propTypes = { order: PropTypes.object.isRequired, bids: PropTypes.array.isRequired, onClose: PropTypes.func.isRequired };
const SHARED = { order: PropTypes.object.isRequired, bids: PropTypes.array.isRequired, against: PropTypes.object, busy: PropTypes.bool, go: PropTypes.func.isRequired, setError: PropTypes.func.isRequired };

function Choose({ order, bids, against, busy, go, setError }) {
  const operators = useQuery(partyOperatorsOptions), prices = pricedBids(bids), lowest = prices[0]?.price;
  const [asking, setAsking] = useState(!prices.length), [chosen, setChosen] = useState([]), [one, setOne] = useState(prices[0]?.locationId ?? null), [price, setPrice] = useState(prices[0] ? String(Number(prices[0].price)) : ""), [note, setNote] = useState("");
  const times = replyTimes(order.eventDateTime), [until, setUntil] = useState(times[1]?.value ?? times[0]?.value ?? null);
  const rows = (operators.data || []).map((operator) => ({ ...operator, bid: bids.find((bid) => bid.locationId === operator.locationId) })).sort((a, b) => (a.bid?.price ?? Infinity) - (b.bid?.price ?? Infinity));
  const open = rows.filter((row) => row.bid?.status !== "PRICED"), pick = (row) => { setError(""); setOne(row.locationId); setPrice(row.bid?.price != null ? String(Number(row.bid.price)) : ""); };
  const ask = () => { if (!chosen.length) { setError("Choose at least one operator."); return; } go({ done: chosen.length === 1 ? "Asked. You’ll see their price here." : `Asked ${chosen.length} operators`, run: () => askPartyOperators({ partyOrderId: order.id, locationIds: chosen, note: note.trim() || undefined, replyBy: until }) }); };
  const give = () => { const amount = priceNumber(price), to = rows.find((row) => row.locationId === one); if (!to) { setError("Choose an operator."); return; } if (!amount) { setError("Enter what the operator is paid for the whole party."); return; }
    go({ done: `Sent to ${bidName(to)}. It’s theirs once they accept.`, run: () => givePartyToOperator({ partyOrderId: order.id, locationId: one, price: amount, note: note.trim() || undefined }) }); };
  if (operators.isPending) return <p role="status">Loading operators…</p>;
  if (operators.isError) return <p className="pr-error" role="alert">The operators couldn’t be loaded. <button type="button" className="cl-retry" onClick={() => operators.refetch()}>Try again</button></p>;
  if (!rows.length) return <p>No food court is run by an operator yet. Add one in Food Court Operators first.</p>;
  return <>
    <div className="pr-how" role="group" aria-label="What to do"><button type="button" aria-pressed={asking} onClick={() => { setError(""); setAsking(true); }}>Ask for prices</button><button type="button" aria-pressed={!asking} onClick={() => { setError(""); setAsking(false); }}>Give the order</button></div>
    {asking ? <>
      {prices.length > 0 && <p className="cl-soft">{prices.length === 1 ? "1 price is in." : `${prices.length} prices are in.`} See them under Give the order.</p>}
      {open.length > 1 && <button type="button" className="pr-more" onClick={() => setChosen(chosen.length === open.length ? [] : open.map((row) => row.locationId))}>{chosen.length === open.length ? "Clear all" : `Choose all ${open.length}`}</button>}
      {open.length ? <ul className="po-list">{open.map((row) => { const on = chosen.includes(row.locationId); return <li key={row.locationId}><button type="button" role="checkbox" aria-checked={on} onClick={() => { setError(""); setChosen(on ? chosen.filter((id) => id !== row.locationId) : [...chosen, row.locationId]); }}><i aria-hidden="true">{on && <CheckIcon weight="bold" />}</i><span><b>{bidName(row)}</b><small>{row.operatorName ? row.locationName : ""}</small>{row.bid?.status === "ASKED" && <Reached bid={row.bid} />}</span>{row.bid && <em data-tone={row.bid.status}>{BID_STATUS[row.bid.status].ours}</em>}</button></li>; })}</ul> : <p>Every operator has sent a price.</p>}
      {times.length > 0 && open.length > 0 && <fieldset><legend>They answer by</legend><div className="pr-how">{times.map((time) => <button key={time.label} type="button" aria-pressed={until === time.value} onClick={() => setUntil(time.value)}>{time.label}</button>)}</div></fieldset>}
      {open.length > 0 && <Note value={note} onChange={setNote} />}
      <p className="cl-soft">They see the event, guests, dishes, place and date. They don’t see the customer’s price or budget, or each other’s prices.</p>
      {open.length > 0 && <button type="button" className="cl-go" disabled={busy} onClick={ask}>{busy ? "Asking…" : chosen.length > 1 ? `Ask ${chosen.length} operators` : "Ask for a price"}</button>}
    </> : <>
      <ul className="po-list" role="radiogroup" aria-label="Operator">{rows.map((row) => <li key={row.locationId}><button type="button" role="radio" aria-checked={one === row.locationId} onClick={() => pick(row)}><i data-round aria-hidden="true">{one === row.locationId && <CheckIcon weight="bold" />}</i>
        <span><b>{bidName(row)}</b><small>{row.bid?.operatorNote || (row.operatorName ? row.locationName : "")}</small></span>{row.bid?.price != null ? <strong>{rupees(row.bid.price)}{Number(row.bid.price) === Number(lowest) && prices.length > 1 && <small>Lowest</small>}</strong> : row.bid ? <em data-tone={row.bid.status}>{BID_STATUS[row.bid.status].ours}</em> : <em>Not asked</em>}</button></li>)}</ul>
      <label className="pr-field">Operator is paid, for the whole party<input className="pr-amount" inputMode="decimal" placeholder="₹0" value={price} onChange={(event) => { setError(""); setPrice(digits(event.target.value)); }} /></label>
      {against ? <PartyProfit price={against.price} priceName={against.priceName} cost={priceNumber(price)} costName="Operator is paid" /> : <p className="cl-soft">Set the customer’s price to see what you keep.</p>}
      <Note value={note} onChange={setNote} />
      <button type="button" className="cl-go" disabled={busy} onClick={give}>{busy ? "Sending…" : priceNumber(price) ? `Give it for ${rupees(priceNumber(price))}` : "Give the order"}</button>
    </>}
  </>;
}
Choose.propTypes = SHARED;

/** Did our last message get to them? */
function Reached({ bid }) { const told = reached(bid); return told && <small className="po-told" data-call={told.call || undefined}>{told.text}</small>; }
Reached.propTypes = { bid: PropTypes.object.isRequired };

const Note = ({ value, onChange }) => <label className="pr-field">Note for the operator <small>Optional</small><textarea rows={2} maxLength={1000} value={value} placeholder="Such as: bring plates and two serving staff" onChange={(event) => onChange(event.target.value)} /></label>;
Note.propTypes = { value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired };

function Given({ bid, against, busy, go, setError }) {
  const [step, setStep] = useState(null), [reason, setReason] = useState(""), [amount, setAmount] = useState(String(Number(bid.agreedPrice))), [reference, setReference] = useState("");
  const accepted = bid.status !== "CHOSEN", move = (next) => { setError(""); setStep(next); };
  const back = () => { if (!reason.trim()) { setError("Tell the operator why."); return; } go({ done: "Taken back", stay: true, run: () => takePartyBack(bid.id, reason.trim()) }); };
  const pay = () => { if (!priceNumber(amount)) { setError("Enter the amount you paid."); return; } if (!reference.trim()) { setError("Enter the bank reference (UTR) of the payment."); return; } go({ done: "Payment recorded", run: () => recordOperatorPayment(bid.id, { amount: priceNumber(amount), reference: reference.trim() }) }); };
  return <>
    <p className="po-state" data-tone={bid.status}>{bid.paidAt ? "Paid" : BID_STATUS[bid.status].ours}</p>
    <Reached bid={bid} />
    {against ? <PartyProfit price={against.price} priceName={against.priceName} cost={Number(bid.agreedPrice)} costName="Operator is paid" /> : <p>Paid <b>{rupees(bid.agreedPrice)}</b> for the whole party.</p>}
    {bid.operatorNote && <p className="pq-note">“{bid.operatorNote}”</p>}
    {bid.paidAt ? <p>{rupees(bid.paidAmount)} paid. Bank reference {bid.paidReference}.</p>
      : step === "back" ? <><label className="pr-field">Why are you taking it back?<textarea autoFocus rows={2} maxLength={1000} value={reason} onChange={(event) => { setError(""); setReason(event.target.value); }} /></label><div className="pq-two"><button type="button" className="pq-plain" disabled={busy} onClick={() => move(null)}>Keep it</button><button type="button" className="cl-go" disabled={busy} onClick={back}>{busy ? "Saving…" : "Take it back"}</button></div></>
        : step === "pay" ? <><p className="cl-soft">Pay them from your bank first, then record it here. The app doesn’t send money.</p><label className="pr-field">Amount paid<input inputMode="decimal" value={amount} onChange={(event) => { setError(""); setAmount(digits(event.target.value)); }} /></label><label className="pr-field">Bank reference (UTR)<input type="text" maxLength={200} autoComplete="off" value={reference} onChange={(event) => { setError(""); setReference(event.target.value); }} /></label><div className="pq-two"><button type="button" className="pq-plain" disabled={busy} onClick={() => move(null)}>Back</button><button type="button" className="cl-go" disabled={busy} onClick={pay}>{busy ? "Saving…" : "Record payment"}</button></div></>
          : <>{!accepted && <p>They have to accept it in the app. Until then you can take it back and give it to someone else.</p>}{accepted && <button type="button" className={bid.status === "DELIVERED" ? "cl-go" : "pq-plain"} onClick={() => move("pay")}>I paid the operator</button>}
            {bid.status !== "DELIVERED" && <button type="button" className="cl-retry" onClick={() => move("back")}>Take it back</button>}</>}
  </>;
}
Given.propTypes = { ...SHARED, bid: PropTypes.object.isRequired };
