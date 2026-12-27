import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CaretDownIcon, CheckCircleIcon, ConfettiIcon, HourglassIcon, PhoneCallIcon, PhoneIcon } from "@phosphor-icons/react";
import { acceptPartyOrderEstimate, cancelMyPartyOrder, getPartyPhones, payPartyOrderAdvance, payPartyOrderBalance, rejectPartyOrderEstimate, requestPartyOrderCallback } from "@/services/party-order-service";
import { useCountdown } from "@/hooks/useCountdown";
import CustomerHallPhotoUpload from "@/components/CustomerHallPhotoUpload";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Confetti, EventScene, FoodRow, PartyFlags } from "@/components/party/Celebration";
import { hasPhotoSharing } from "@/lib/loginOptions";
import { partyName, sceneOf } from "@/lib/celebrations";
import { spaced } from "@/lib/partyPhones";
import { advanceOf, balanceOf, dayOf, isClaimed, rupees, statusOf, totalOf } from "@/lib/partyOrders";

const PAY_FIRST = "Pay our team first, then tap here. No money is taken in the app.";

function HeldFor({ until }) {
  const { days, hours, minutes, expired } = useCountdown(until), part = (n, word) => n > 0 && `${n} ${word}${n === 1 ? "" : "s"}`;
  return <p className="cl-hint">{expired ? "This price has run out." : `We hold this price for ${(days > 0 ? [part(days, "day"), part(hours, "hour")] : [part(hours, "hour"), part(minutes, "minute")]).filter(Boolean).join(" ") || "a moment"}.`}</p>;
}
HeldFor.propTypes = { until: PropTypes.string.isRequired };

/** One party, dressed for its event: when it is, what is cooking and the one thing to do next. */
export default function UserPartyOrderCard({ order }) {
  const client = useQueryClient(), [asking, setAsking] = useState(null), [party, setParty] = useState(0);
  const { data: phones = [] } = useQuery({ queryKey: ["party-phones"], queryFn: getPartyPhones, staleTime: 60_000 });
  useEffect(() => { if (!party) return; const timer = setTimeout(() => setParty(0), 2000); return () => clearTimeout(timer); }, [party]);
  const options = (call, done, failed, cheer) => ({
    mutationFn: () => call(order.id),
    onSuccess: async () => { if (cheer) setParty(Date.now()); await client.invalidateQueries({ queryKey: ["my-party-orders"] }); toast.success(done); },
    onError: (error) => { client.invalidateQueries({ queryKey: ["my-party-orders"] }); toast.error(error?.response?.data?.message || failed); },
  });
  const accept = useMutation(options(acceptPartyOrderEstimate, "Lovely. The advance books your date.", "Could not accept the price", true));
  const reject = useMutation(options(rejectPartyOrderEstimate, "Price declined.", "Could not decline the price"));
  const advancePaid = useMutation(options(payPartyOrderAdvance, "Thank you. We’ll check it and book your date.", "Could not send this", true));
  const balancePaid = useMutation(options(payPartyOrderBalance, "Thank you. We’ll check it and close your party.", "Could not send this", true));
  const callback = useMutation(options(requestPartyOrderCallback, "We will call you soon.", "Could not ask for a call"));
  const cancel = useMutation(options(cancelMyPartyOrder, "Party cancelled.", "Could not cancel the party"));
  const busy = [accept, reject, advancePaid, balancePaid, callback, cancel].some((action) => action.isPending);

  const info = statusOf(order), status = info.key, day = dayOf(order), total = totalOf(order), advance = advanceOf(order), balance = balanceOf(order), claimed = isClaimed(order);
  const off = ["REJECTED", "CANCELLED"].includes(status), past = status === "COMPLETED", name = partyName(order.eventType);
  const quotes = (Array.isArray(order.menuItemDetails) ? order.menuItemDetails : []).filter((item) => item?.itemName), quoted = Number(order.quotedTotal) || 0;
  const canCancel = ["NEW", "UNDER_REVIEW", "PENDING_ESTIMATE", "ESTIMATE_SENT", "ESTIMATE_EXPIRED"].includes(status) || (status === "ADVANCE_PENDING" && !claimed);
  const ask = {
    accept: { title: `Book it for ${rupees(total)}?`, text: `An advance of ${rupees(advance)} holds your date.`, label: "Yes, book it", action: accept },
    reject: { title: "Say no to this price?", text: "This closes your request. You can always plan another party.", label: "No thanks", action: reject },
    advance: { title: `Did you pay ${rupees(advance)}?`, text: "We’ll check it and book your date. No money is taken here.", label: "Yes, I paid", action: advancePaid },
    balance: { title: `Did you pay ${rupees(balance)}?`, text: "We’ll check it and close your party. No money is taken here.", label: "Yes, I paid", action: balancePaid },
    cancel: { title: "Cancel this party?", text: "We’ll stop planning it.", label: "Cancel party", action: cancel },
  }[asking];
  const confirm = <AlertDialog open={Boolean(ask)} onOpenChange={(open) => { if (!open) setAsking(null); }}><AlertDialogContent size="sm">
    <AlertDialogHeader><AlertDialogTitle>{ask?.title}</AlertDialogTitle><AlertDialogDescription>{ask?.text}</AlertDialogDescription></AlertDialogHeader>
    <AlertDialogFooter><AlertDialogCancel>Go back</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={() => { ask?.action.mutate(); setAsking(null); }}>{ask?.label}</AlertDialogAction></AlertDialogFooter>
  </AlertDialogContent></AlertDialog>;

  return <article className="cl-card" data-event={sceneOf(order.eventType)} data-past={past || undefined} data-off={off || undefined} data-testid="customer-party-order-card" aria-label={[name, day?.short].filter(Boolean).join(", ")}>
    <div className="cl-cover"><EventScene event={order.eventType} still={off} />
      <div className="cl-when"><h2 className="cl-name">{name}</h2><p>{past || off ? [day?.short, past ? order.numberOfPeople && `${order.numberOfPeople} fed` : info.mine].filter(Boolean).join(", ") : day ? <>{day.date}<br />{day.time}</> : "Date to be fixed"}</p></div>
      {!past && !off && status !== "DELIVERED" && day && day.days >= 0 && (day.days > 1 ? <div className="cl-count"><b>{day.days}</b>days to go</div> : <div className="cl-count" data-word>{day.days ? "It’s tomorrow!" : "It’s today!"}</div>)}
    </div>
    {past && hasPhotoSharing() && <div className="cl-body"><CustomerHallPhotoUpload order={order} /></div>}
    {!past && !off && <div className="cl-body">
      <PartyFlags step={info.step} />
      <FoodRow order={order}><span>{status === "ESTIMATE_SENT" ? info.mine : total != null ? `${rupees(total)} in all` : quoted > 0 ? `${rupees(quoted)} if your date is free` : info.mine}</span></FoodRow>
      {status === "ESTIMATE_SENT" ? <>
        <div className="cl-price"><strong>{rupees(total)}</strong><span>{rupees(advance)} books your date</span>{order.estimateNote && <p>{order.estimateNote}</p>}</div>
        <button type="button" className="cl-go" disabled={busy || total == null} onClick={() => setAsking("accept")}>Yes, book it</button>
        {order.estimateExpiresAt && <HeldFor until={order.estimateExpiresAt} />}</>
        : status === "ESTIMATE_EXPIRED" ? <button type="button" className="cl-go" disabled={busy || order.callbackRequested} onClick={() => callback.mutate()}>{order.callbackRequested ? "We’ll call you with a new price" : "Ask for a new price"}</button>
          : claimed ? <p className="cl-said" data-wait role="status"><HourglassIcon size={21} weight="fill" aria-hidden="true" />{info.mine}</p>
            : status === "ADVANCE_PENDING" ? <><button type="button" className="cl-go" disabled={busy || advance == null} onClick={() => setAsking("advance")}>I paid the {rupees(advance)} advance</button><p className="cl-hint">{PAY_FIRST}</p></>
              : status === "DELIVERED" ? <><button type="button" className="cl-go" disabled={busy || balance == null} onClick={() => setAsking("balance")}>I paid the {rupees(balance)} balance</button><p className="cl-hint">{PAY_FIRST}</p></>
                : status === "CONFIRMED" ? <p className="cl-said"><ConfettiIcon size={22} weight="fill" aria-hidden="true" />{info.mine}</p>
                  : quoted > 0 || total != null ? <p className="cl-hint">{info.mine}</p> : null}
      {phones.length > 1 && <div className="cl-row cl-calls">{phones.map((phone) => <a key={phone} href={`tel:+91${phone}`} aria-label={`Call us on ${spaced(phone)}`}><PhoneIcon size={18} weight="fill" aria-hidden="true" />{spaced(phone)}</a>)}</div>}
      <div className="cl-row">
        {phones.length === 1 && <a href={`tel:+91${phones[0]}`}><PhoneIcon size={19} weight="fill" aria-hidden="true" />Call us</a>}
        {order.callbackRequested ? <span><CheckCircleIcon size={19} weight="fill" aria-hidden="true" />We’ll call you</span> : status !== "ESTIMATE_EXPIRED" && <button type="button" disabled={busy} onClick={() => callback.mutate()}><PhoneCallIcon size={19} weight="fill" aria-hidden="true" />Call me back</button>}
      </div>
      {status === "ESTIMATE_SENT" ? <button type="button" className="cl-quiet" disabled={busy} onClick={() => setAsking("reject")}>No thanks</button> : canCancel && <button type="button" className="cl-quiet" disabled={busy} onClick={() => setAsking("cancel")}>Cancel</button>}
      <details className="cl-more"><summary>Menu and details<CaretDownIcon size={18} aria-hidden="true" /></summary><div>
        {quotes.length > 0 ? <dl className="cl-lines">{quotes.map((item, i) => <div key={item.id ?? i}><dt>{item.itemName}</dt>{item.quotedPrice != null && <dd>{rupees(item.quotedPrice)} a guest</dd>}</div>)}</dl> : <p>{(order.menuItems || []).join(", ")}</p>}
        {order.advancePaidAmount != null && <dl className="cl-lines"><div><dt>Advance received</dt><dd>{rupees(order.advancePaidAmount)}</dd></div><div><dt>Balance after the party</dt><dd>{rupees(balance)}</dd></div></dl>}
        {order.venue && <div><h3>Where</h3><p>{order.venue}</p></div>}{order.specialNotes && <div><h3>Your note</h3><p>{order.specialNotes}</p></div>}
        <p className="cl-soft">Booking #{order.id}</p>
      </div></details>
    </div>}
    {party > 0 && <Confetti key={party} />}
    {confirm}
  </article>;
}
UserPartyOrderCard.propTypes = { order: PropTypes.object.isRequired };
