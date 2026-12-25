import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CaretDownIcon, ClockIcon, MapPinIcon, PhoneCallIcon, PhoneIcon, UserIcon, UsersIcon } from "@phosphor-icons/react";
import CountdownTimer from "@/components/CountdownTimer";
import { DateLeaf, Dishes } from "@/components/party/PartyBits";
import { submitPartyOrderEstimate, updatePartyOrderStatus, markPartyOrderDelivered } from "@/services/party-order-service";
import { balanceOf, eventName, leafOf, rupees, statusOf, totalOf } from "@/lib/partyOrders";
import PartyOrderEstimateDialog from "./PartyOrderEstimateDialog";

const PRICEABLE = ["NEW", "UNDER_REVIEW", "PENDING_ESTIMATE", "ESTIMATE_SENT"];

/** The money behind a party, as far as it is known. */
function moneyLines(order) {
  const total = totalOf(order), budget = Number(order.budgetAmount) || 0, profit = order.estimatedTotalProfit;
  const booked = ["CONFIRMED", "DELIVERED", "COMPLETED"].includes(order.status);
  return [
    total != null && ["Price", rupees(total)],
    order.estimatedTotalExpense != null && ["Cost", rupees(order.estimatedTotalExpense)],
    profit != null && ["Profit", rupees(profit), profit > 0 ? "good" : profit < 0 ? "bad" : null],
    budget > 0 && ["Customer's budget", rupees(budget)],
    budget > 0 && total != null && total !== budget && [total > budget ? "Over budget by" : "Under budget by", rupees(Math.abs(total - budget)), total > budget ? "bad" : "good"],
    booked && order.advancePaidAmount != null && ["Advance received", rupees(order.advancePaidAmount), "good"],
    booked && (order.balancePaid ? ["Balance received", rupees(order.balancePaidAmount), "good"] : ["Balance to collect", rupees(balanceOf(order)), "bad"]),
  ].filter(Boolean);
}

export default function PartyOrderCard({ order }) {
  const [pricing, setPricing] = useState(false);
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["party-orders"] });
  const options = (call, done, failed) => ({ mutationFn: call, onSuccess: () => { refresh(); toast.success(done); }, onError: (error) => toast.error(error?.response?.data?.message || failed) });
  const review = useMutation(options(() => updatePartyOrderStatus(order.id, "UNDER_REVIEW"), "Marked as under review", "Could not update the booking"));
  // The customer already saw this price, so it can go out with one tap.
  const sendQuoted = useMutation(options(() => submitPartyOrderEstimate(order.id, { estimatedAmount: Number(order.quotedTotal), currency: "INR" }), "Price confirmed and sent to the customer.", "Could not send the price"));
  const deliver = useMutation(options(() => markPartyOrderDelivered(order.id), "Marked as delivered. The customer now sees the balance.", "Could not mark as delivered"));

  const { status } = order, info = statusOf(order), leaf = leafOf(order), total = totalOf(order), quoted = Number(order.quotedTotal) || 0;
  const priceable = PRICEABLE.includes(status), oneTap = priceable && quoted > 0 && total == null, lines = moneyLines(order), closed = info.group === "CLOSED";
  return <>
    <article className="po-card" data-party={status} data-testid="admin-party-order-card">
      <div className="po-top">
        <DateLeaf order={order} />
        <div className="po-name"><h2>{order.userName || "Customer"}</h2><p>{eventName(order)} · #{order.id}</p><span className="po-status">{info.admin}</span></div>
        {(total ?? quoted) > 0 && <div className="po-price"><small>{total == null ? "Price shown" : "Price"}</small><strong>{rupees(total ?? quoted)}</strong></div>}
      </div>
      <div className="po-facts">
        {leaf && <span><ClockIcon size={17} aria-hidden="true" />{leaf.time}{!closed && <b className="pq-away">{leaf.away}</b>}</span>}
        <span><UsersIcon size={17} aria-hidden="true" />{order.numberOfPeople ?? "—"} guests</span>
        {order.venue && <span><MapPinIcon size={17} aria-hidden="true" />{order.venue}</span>}
      </div>
      <Dishes items={order.menuItems} limit={5} />
      {order.callbackRequested && !closed && <p className="po-next">Asked for a call back.</p>}
      {status === "ESTIMATE_SENT" && order.estimateExpiresAt && <CountdownTimer targetDate={order.estimateExpiresAt} label="Price valid for" expiredLabel="Price expired" className="po-count" />}
      {oneTap ? <div className="po-two"><button type="button" className="po-plain" onClick={() => setPricing(true)}>Change price</button>
        <button type="button" className="po-go" disabled={sendQuoted.isPending} onClick={() => sendQuoted.mutate()}>{sendQuoted.isPending ? "Sending…" : `Confirm ${rupees(quoted)}`}</button></div>
        : priceable && <button type="button" className={total == null ? "po-go" : "po-plain"} onClick={() => setPricing(true)}>{total == null ? "Set the price" : "Change price"}</button>}
      {status === "CONFIRMED" && <button type="button" className="po-go" disabled={deliver.isPending} onClick={() => deliver.mutate()}>{deliver.isPending ? "Saving…" : "Mark as delivered"}</button>}
      {status === "ADVANCE_PENDING" && <p className="po-next">Waiting for the customer’s advance.</p>}
      {status === "DELIVERED" && <p className="po-next">Collect {rupees(balanceOf(order))} from the customer.</p>}
      {(lines.length > 0 || order.specialNotes || order.estimateNote || order.adminNotes) && <details className="po-more"><summary>Money and notes<CaretDownIcon size={17} aria-hidden="true" /></summary><div className="po-more-body">
        {lines.length > 0 && <dl className="po-lines">{lines.map(([label, value, mood]) => <div key={label} data-good={mood === "good" || undefined} data-bad={mood === "bad" || undefined}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        {order.specialNotes && <div><h3>From the customer</h3><p>{order.specialNotes}</p></div>}
        {order.estimateNote && <div><h3>Sent with the price</h3><p>{order.estimateNote}</p></div>}
        {order.adminNotes && <div><h3>Only for your team</h3><p>{order.adminNotes}</p></div>}
        {order.inspiredByPostId && <p>Came from the Wall of Happiness</p>}
      </div></details>}
      {(order.userPhone || status === "NEW") && <div className="po-foot">
        {order.userPhone && <a href={`tel:${order.userPhone}`} aria-label={`Call ${order.userName || "customer"}`}>{order.callbackRequested ? <PhoneCallIcon size={18} weight="fill" aria-hidden="true" /> : <PhoneIcon size={18} aria-hidden="true" />}Call</a>}
        {status === "NEW" && <button type="button" disabled={review.isPending} onClick={() => review.mutate()}><UserIcon size={18} aria-hidden="true" />Mark under review</button>}
      </div>}
    </article>
    {pricing && <PartyOrderEstimateDialog open={pricing} onOpenChange={setPricing} order={order} onSubmitted={() => { setPricing(false); refresh(); }} />}
  </>;
}
PartyOrderCard.propTypes = { order: PropTypes.object.isRequired };
