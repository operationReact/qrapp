import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { acceptPartyOrderEstimate, rejectPartyOrderEstimate, payPartyOrderAdvance, payPartyOrderBalance, requestPartyOrderCallback, cancelMyPartyOrder } from "@/services/party-order-service";
import { toast } from "sonner";
import { CaretDownIcon, CheckCircleIcon, ClockIcon, MapPinIcon, PhoneCallIcon, PhoneIcon, UsersIcon } from "@phosphor-icons/react";
import CountdownTimer from "@/components/CountdownTimer";
import CustomerHallPhotoUpload from "@/components/CustomerHallPhotoUpload";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DateLeaf, Dishes } from "@/components/party/PartyBits";
import { hasPhotoSharing } from "@/lib/loginOptions";
import { advanceOf, balanceOf, eventName, leafOf, rupees, statusOf, totalOf } from "@/lib/partyOrders";

const ADMIN_PHONE = import.meta.env.VITE_ADMIN_PHONE || "";
const STEPS = ["Request", "Price", "Booked", "Done"];

/** One party booking: when it is, where it stands, and the one thing to do next. */
export default function UserPartyOrderCard({ order }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(null);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["my-party-orders"] });
  const options = (call, done, failed) => ({
    mutationFn: () => call(order.id),
    onSuccess: async () => { await invalidate(); toast.success(done); },
    onError: (error) => toast.error(error?.response?.data?.message || failed),
  });
  const accept = useMutation(options(acceptPartyOrderEstimate, "Price accepted. The advance comes next.", "Could not accept the price"));
  const reject = useMutation(options(rejectPartyOrderEstimate, "Price declined.", "Could not decline the price"));
  const advancePaid = useMutation(options(payPartyOrderAdvance, "Advance recorded. Your booking is confirmed.", "Could not record the advance"));
  const balancePaid = useMutation(options(payPartyOrderBalance, "Balance recorded. All done.", "Could not record the balance"));
  const callback = useMutation(options(requestPartyOrderCallback, "We will call you soon.", "Could not ask for a call"));
  const cancel = useMutation(options(cancelMyPartyOrder, "Booking cancelled.", "Could not cancel the booking"));
  const busy = [accept, reject, advancePaid, balancePaid, callback, cancel].some((action) => action.isPending);

  const { status } = order, info = statusOf(order), leaf = leafOf(order), total = totalOf(order), advance = advanceOf(order), balance = balanceOf(order);
  const quotes = (Array.isArray(order.menuItemDetails) ? order.menuItemDetails : []).filter((item) => item.quotedPrice != null);
  const expired = order.estimateExpiresAt && Date.parse(order.estimateExpiresAt) <= Date.now();
  const canCancel = ["NEW", "UNDER_REVIEW", "PENDING_ESTIMATE", "ESTIMATE_SENT"].includes(status);
  const canContact = !["CONFIRMED", "CANCELLED", "COMPLETED"].includes(status);
  const shown = total ?? (Number(order.quotedTotal) > 0 ? Number(order.quotedTotal) : null);
  const recordOnly = "Do this only if you have already paid. No money is taken here.";
  const ask = {
    accept: { title: `Accept ${rupees(total)}?`, text: `Your advance will be ${rupees(advance)}.`, label: "Accept price", action: accept },
    reject: { title: "Decline this price?", text: "This closes your request.", label: "Decline price", action: reject },
    advance: { title: `Advance of ${rupees(advance)} paid?`, text: recordOnly, label: "Yes, I paid", action: advancePaid },
    balance: { title: `Balance of ${rupees(balance)} paid?`, text: recordOnly, label: "Yes, I paid", action: balancePaid },
    cancel: { title: "Cancel this booking?", text: "This cancels your party request.", label: "Cancel booking", action: cancel },
  }[asking];

  return <>
    <article className="po-card" data-party={status} data-testid="customer-party-order-card">
      <div className="po-top">
        <DateLeaf order={order} />
        <div className="po-name"><h2>{eventName(order)}</h2><p>Booking #{order.id}</p><span className="po-status">{info.mine}</span></div>
        {shown != null && <div className="po-price"><small>{total == null ? "Price shown" : status === "COMPLETED" ? "Total" : "Price"}</small><strong>{rupees(shown)}</strong></div>}
      </div>
      <div className="po-facts">
        {leaf && <span><ClockIcon size={17} aria-hidden="true" />{leaf.time}{info.step != null && leaf.days >= 0 && ` · ${leaf.away}`}</span>}
        <span><UsersIcon size={17} aria-hidden="true" />{order.numberOfPeople ?? "—"} guests</span>
        {order.venue && <span><MapPinIcon size={17} aria-hidden="true" />{order.venue}</span>}
      </div>
      <Dishes items={order.menuItems} />
      {info.step != null && <ol className="po-steps" aria-label="Booking progress">{STEPS.map((label, i) => <li key={label} data-state={info.step > i || status === "COMPLETED" ? "done" : info.step === i ? "now" : undefined} aria-current={info.step === i ? "step" : undefined}>{label}</li>)}</ol>}
      {status === "ESTIMATE_SENT" ? <section className="po-pay" aria-label="Your price">
        <div className="po-pay-line"><span>Advance to book</span><strong>{rupees(advance)}</strong></div>
        {order.estimateExpiresAt && <CountdownTimer targetDate={order.estimateExpiresAt} label="Price valid for" expiredLabel="Price expired" className="po-count" />}
        {order.estimateNote && <p>{order.estimateNote}</p>}
        <div className="po-two"><button type="button" className="po-plain" disabled={busy} onClick={() => setAsking("reject")}>Decline</button><button type="button" className="po-go" disabled={busy || expired || total == null} onClick={() => setAsking("accept")}>Accept price</button></div>
      </section>
        : status === "ADVANCE_PENDING" ? <section className="po-pay" aria-label="Advance">
          <div className="po-pay-line"><span>Advance due</span><strong>{rupees(advance)}</strong></div>
          <button type="button" className="po-go" disabled={busy || advance == null} onClick={() => setAsking("advance")}>{advancePaid.isPending ? "Saving…" : "I paid the advance"}</button><p>Pay our team first. No money is taken in the app.</p>
        </section>
          : status === "DELIVERED" ? <section className="po-pay" aria-label="Balance">
            <div className="po-pay-line"><span>Balance due</span><strong>{rupees(balance)}</strong></div>
            <button type="button" className="po-go" disabled={busy || balance == null} onClick={() => setAsking("balance")}>{balancePaid.isPending ? "Saving…" : "I paid the balance"}</button><p>{order.advancePaidAmount != null && `Advance received: ${rupees(order.advancePaidAmount)}. `}No money is taken in the app.</p>
          </section>
            : <p className="po-next">{info.next}</p>}
      {hasPhotoSharing() && <CustomerHallPhotoUpload order={order} />}
      {(quotes.length > 0 || order.specialNotes) && <details className="po-more"><summary>Details<CaretDownIcon size={17} aria-hidden="true" /></summary><div className="po-more-body">
        {quotes.length > 0 && <div><h3>Price per guest</h3><dl className="po-lines">{quotes.map((item, i) => <div key={item.id ?? i}><dt>{item.itemName}</dt><dd>{rupees(item.quotedPrice)}</dd></div>)}</dl></div>}
        {order.specialNotes && <div><h3>Your note</h3><p>{order.specialNotes}</p></div>}
      </div></details>}
      {(canContact || canCancel) && <div className="po-foot">
        {canContact && ADMIN_PHONE && <a href={`tel:${ADMIN_PHONE}`}><PhoneIcon size={18} aria-hidden="true" />Call us</a>}
        {canContact && (order.callbackRequested ? <span><CheckCircleIcon size={18} weight="fill" aria-hidden="true" />Callback requested</span> : <button type="button" disabled={busy} onClick={() => callback.mutate()}><PhoneCallIcon size={18} aria-hidden="true" />{callback.isPending ? "Asking…" : "Call me back"}</button>)}
        {canCancel && <button type="button" data-quiet disabled={busy} onClick={() => setAsking("cancel")}>Cancel</button>}
      </div>}
    </article>
    <AlertDialog open={Boolean(ask)} onOpenChange={(open) => { if (!open) setAsking(null); }}>
      <AlertDialogContent size="sm">
        <AlertDialogHeader><AlertDialogTitle>{ask?.title}</AlertDialogTitle><AlertDialogDescription>{ask?.text}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Go back</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={() => { ask?.action.mutate(); setAsking(null); }}>{ask?.label}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
UserPartyOrderCard.propTypes = { order: PropTypes.object.isRequired };
