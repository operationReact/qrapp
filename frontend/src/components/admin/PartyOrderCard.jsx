import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CaretDownIcon, CaretRightIcon, ChefHatIcon, MapPinIcon, PhoneCallIcon, PhoneIcon, UsersIcon } from "@phosphor-icons/react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { EventScene } from "@/components/party/Celebration";
import { checkPartyPayment, markPartyCustomerCalled, markPartyOrderDelivered, submitPartyOrderEstimate, updatePartyOrderStatus } from "@/services/party-order-service";
import { partyName, sceneOf } from "@/lib/celebrations";
import { agreedCost, bidName, bidSummary, givenBid } from "@/lib/partyBids";
import { advanceOf, balanceOf, dayOf, isClaimed, partyProfit, rupees, statusOf, totalOf } from "@/lib/partyOrders";
import PartyOrderEstimateDialog from "./PartyOrderEstimateDialog";
import OperatorSheet from "./party/OperatorSheet";

const PRICEABLE = ["NEW", "UNDER_REVIEW", "PENDING_ESTIMATE", "ESTIMATE_SENT", "ESTIMATE_EXPIRED"], CANCELLABLE = [...PRICEABLE, "ADVANCE_PENDING", "CONFIRMED"];

/** The money behind a party, as far as it is known. */
function moneyLines(order, agreed) {
  const total = totalOf(order), budget = Number(order.budgetAmount) || 0, cost = agreed ?? order.estimatedTotalExpense, sum = partyProfit(total, cost), profit = sum?.profit;
  const booked = ["CONFIRMED", "DELIVERED", "COMPLETED"].includes(order.status);
  return [
    total != null && ["Price", rupees(total)],
    cost != null && [agreed == null ? "Making cost" : "Paid to the operator", rupees(cost)],
    sum && ["GST inside the price", rupees(sum.gst)],
    profit != null && [profit < 0 ? "Loss" : "Profit", rupees(Math.abs(profit)), profit > 0 ? "good" : profit < 0 ? "bad" : null],
    budget > 0 && ["Customer's budget", rupees(budget)],
    budget > 0 && total != null && total !== budget && [total > budget ? "Over budget by" : "Under budget by", rupees(Math.abs(total - budget)), total > budget ? "bad" : "good"],
    booked && order.advancePaidAmount != null && ["Advance received", rupees(order.advancePaidAmount), "good"],
    booked && (order.balancePaid ? ["Balance received", rupees(order.balancePaidAmount), "good"] : ["Balance to collect", rupees(balanceOf(order)), "bad"]),
  ].filter(Boolean);
}

/** One booking for the team: the event at a glance, then the next move. */
export default function PartyOrderCard({ order, place, bids: offers }) {
  const bids = offers || []; // Without offers, this person can't give the party to an operator.
  const [pricing, setPricing] = useState(false), [sheet, setSheet] = useState(false), [asking, setAsking] = useState(null), client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["party-orders"] });
  const options = (call, done, failed) => ({ mutationFn: call, onSuccess: (_, value) => { refresh(); toast.success(typeof done === "function" ? done(value) : done); }, onError: (error) => { refresh(); toast.error(error?.response?.data?.message || failed); } });
  const review = useMutation(options(() => updatePartyOrderStatus(order.id, "UNDER_REVIEW"), "The customer sees you’re working on it.", "Could not update the booking"));
  // The customer already saw this price, so it can go out with one tap.
  const sendQuoted = useMutation(options(() => submitPartyOrderEstimate(order.id, { estimatedAmount: Number(order.quotedTotal), currency: "INR" }), "Price confirmed and sent to the customer.", "Could not send the price"));
  const deliver = useMutation(options(() => markPartyOrderDelivered(order.id), "Delivered. The customer now sees the balance.", "Could not mark as delivered"));
  const paid = useMutation(options((received) => checkPartyPayment(order.id, received), (received) => received ? "Payment recorded." : "The customer is asked to pay again.", "Could not save the payment"));
  const called = useMutation(options(() => markPartyCustomerCalled(order.id), "Marked as called.", "Could not save this"));
  const cancel = useMutation(options(() => updatePartyOrderStatus(order.id, "CANCELLED"), "Cancelled. The customer sees it in the app.", "Could not cancel the booking"));
  const busy = [review, sendQuoted, deliver, paid, called, cancel].some((action) => action.isPending);

  const info = statusOf(order), status = info.key, day = dayOf(order), total = totalOf(order), quoted = Number(order.quotedTotal) || 0, closed = info.group === "CLOSED", claimed = isClaimed(order);
  const priceable = PRICEABLE.includes(status), oneTap = priceable && quoted > 0 && total == null, agreed = agreedCost(bids), given = givenBid(bids), summary = bidSummary(bids, rupees), lines = moneyLines(order, agreed), due = order.status === "DELIVERED" ? balanceOf(order) : advanceOf(order), part = order.status === "DELIVERED" ? "balance" : "advance";
  const early = status === "CONFIRMED" && day && day.days > 0, who = order.userName || "Customer", dishes = (Array.isArray(order.menuItems) ? order.menuItems : []).filter(Boolean);
  const ask = {
    paid: { title: `${rupees(due)} received from ${who}?`, text: part === "advance" ? "This books the party." : "This closes the booking.", label: "Yes, received", run: () => paid.mutate(true) },
    deliver: { title: "Is the food delivered?", text: early ? `The party is on ${day.date}. Do this only once the food has reached them.` : `${who} is then asked for the balance of ${rupees(balanceOf(order))}.`, label: "Yes, delivered", run: () => deliver.mutate() },
    cancel: { title: `Cancel ${who}’s party?`, text: order.advancePaid ? `They paid ${rupees(order.advancePaidAmount)}. Return it to them yourself, and call them first.` : "They see it as cancelled in the app. Call them so they know why.", label: "Cancel party", run: () => cancel.mutate() },
  }[asking];

  return <>
    <article className="pq-card" data-event={sceneOf(order.eventType)} data-closed={closed || undefined} data-testid="admin-party-order-card">
      <header><EventScene event={order.eventType} still /><div><h2 className="cl-name">{partyName(order.eventType)}</h2><p>{day ? `${day.date}, ${day.time}` : "No date yet"}</p></div>{day && !closed && <b>{day.away}</b>}</header>
      <div className="pq-body">
        <div className="pq-who"><div><h3>{who}</h3><p>{info.admin}</p></div>{(total ?? quoted) > 0 && <p><small>{total == null ? "Price shown" : "Price"}</small><strong>{rupees(total ?? quoted)}</strong></p>}</div>
        <p className="pq-facts"><span><UsersIcon size={18} weight="fill" aria-hidden="true" />{order.numberOfPeople ?? "—"} guests</span>{order.venue && <span><MapPinIcon size={18} weight="fill" aria-hidden="true" />{order.venue}</span>}</p>
        {dishes.length > 0 && <p className="pq-dishes">{dishes.join(", ")}</p>}
        {order.specialNotes && !closed && <p className="pq-note">“{order.specialNotes}”</p>}
        {order.callbackRequested && !closed && <div className="pq-callback"><span>Asked you to call</span><button type="button" disabled={busy} onClick={() => called.mutate()}>I called</button></div>}
        {claimed ? <div className="pq-check"><p>{who} says the {part} of <b>{rupees(due)}</b> is paid. Did it arrive?</p><div className="pq-two"><button type="button" className="pq-plain" disabled={busy} onClick={() => paid.mutate(false)}>Not yet</button><button type="button" className="cl-go" disabled={busy} onClick={() => setAsking("paid")}>Yes, received</button></div></div>
          : oneTap ? <div className="pq-two"><button type="button" className="pq-plain" disabled={busy} onClick={() => setPricing(true)}>Change price</button><button type="button" className="cl-go" disabled={busy} onClick={() => sendQuoted.mutate()}>{sendQuoted.isPending ? "Sending…" : `Confirm ${rupees(quoted)}`}</button></div>
            : priceable ? <button type="button" className={status === "ESTIMATE_SENT" ? "pq-plain" : "cl-go"} disabled={busy} onClick={() => setPricing(true)}>{status === "ESTIMATE_SENT" ? "Change price" : status === "ESTIMATE_EXPIRED" ? "Send a new price" : "Set the price"}</button>
              : status === "ADVANCE_PENDING" ? <button type="button" className="pq-plain" disabled={busy || due == null} onClick={() => setAsking("paid")}>Advance of {rupees(due)} received</button>
                : status === "CONFIRMED" ? <button type="button" className={early ? "pq-plain" : "cl-go"} disabled={busy} onClick={() => setAsking("deliver")}>Food delivered</button>
                  : status === "DELIVERED" && <button type="button" className="cl-go" disabled={busy || due == null} onClick={() => setAsking("paid")}>Balance of {rupees(due)} received</button>}
        {offers && (summary || !["DELIVERED"].includes(status) && !closed) ? <button type="button" className="po-strip" data-tone={given?.paidAt ? "PAID" : summary?.tone} disabled={closed && !given} onClick={() => setSheet(true)}><ChefHatIcon size={22} weight="fill" aria-hidden="true" /><span><b>{summary?.title || "Give to an operator"}</b><small>{summary?.text || "Ask for prices, or give it to one"}</small></span><CaretRightIcon size={16} weight="bold" aria-hidden="true" /></button> : null}
        <div className="pq-foot">
          {order.userPhone && <a href={`tel:${order.userPhone}`} aria-label={`Call ${who}`}>{order.callbackRequested ? <PhoneCallIcon size={18} weight="fill" aria-hidden="true" /> : <PhoneIcon size={18} weight="fill" aria-hidden="true" />}Call</a>}
          {status === "NEW" && <button type="button" disabled={busy} onClick={() => review.mutate()}>I’m on it</button>}
          {CANCELLABLE.includes(status) && !claimed && <button type="button" data-quiet disabled={busy} onClick={() => setAsking("cancel")}>{priceable ? "Can’t do it" : "Cancel"}</button>}
        </div>
        <details className="cl-more"><summary>Money and notes<CaretDownIcon size={18} aria-hidden="true" /></summary><div>
          {lines.length > 0 && <dl className="cl-lines">{lines.map(([label, value, mood]) => <div key={label} data-mood={mood || undefined}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
          {order.estimateNote && <div><h3>Sent with the price</h3><p>{order.estimateNote}</p></div>}{order.adminNotes && <div><h3>Only for your team</h3><p>{order.adminNotes}</p></div>}{closed && order.specialNotes && <div><h3>From the customer</h3><p>{order.specialNotes}</p></div>}
          <p className="cl-soft">Booking #{order.id}{place ? `, ${place}` : ""}{order.inspiredByPostId ? ". Came from the Wall of Happiness" : ""}</p>
        </div></details>
      </div>
    </article>
    {pricing && <PartyOrderEstimateDialog onClose={() => setPricing(false)} order={order} agreed={agreed} operatorName={given ? bidName(given) : undefined} />}
    {sheet && <OperatorSheet order={order} bids={bids} onClose={() => setSheet(false)} />}
    <AlertDialog open={Boolean(ask)} onOpenChange={(open) => { if (!open) setAsking(null); }}><AlertDialogContent size="sm">
      <AlertDialogHeader><AlertDialogTitle>{ask?.title}</AlertDialogTitle><AlertDialogDescription>{ask?.text}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Go back</AlertDialogCancel><AlertDialogAction onClick={() => { ask?.run(); setAsking(null); }}>{ask?.label}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </>;
}
PartyOrderCard.propTypes = { order: PropTypes.object.isRequired, place: PropTypes.string, bids: PropTypes.array };
