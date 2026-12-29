import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MapPinIcon, PhoneIcon, UsersIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import DeviceAlerts from "@/components/admin/DeviceAlerts";
import { EventScene } from "@/components/party/Celebration";
import { partyName, sceneOf } from "@/lib/celebrations";
import { MY_GROUPS, myParty, priceNumber } from "@/lib/partyBids";
import { dayOf, rupees } from "@/lib/partyOrders";
import { myPartyBidsOptions } from "@/query/options/party-orders";
import { acceptParty, declineParty, markMyPartyDelivered, sendPartyPrice } from "@/services/party-order-service";

const digits = (value) => value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
const EMPTY = { ANSWER: "Nothing to answer now", SENT: "No price is with Bro & Bro", MINE: "No party to deliver yet", DONE: "No party delivered yet", CLOSED: "No closed parties" };
const when = (value) => new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The operator's parties: prices to send, parties to accept, and parties to deliver. */
export default function MyParties({ locationId }) {
  const saved = useQuery({ ...myPartyBidsOptions(locationId), refetchInterval: 60_000 }), all = (saved.data || []).map((bid) => ({ ...bid, view: myParty(bid) })), [picked, setPicked] = useState(null);
  const groups = MY_GROUPS.map(([key, label]) => ({ key, label, bids: all.filter((bid) => bid.view.group === key).sort((a, b) => Date.parse(a.eventDateTime) - Date.parse(b.eventDateTime)) }));
  const current = groups.find((group) => group.key === picked) || groups.find((group) => group.bids.length) || groups[0];
  const earned = all.filter((bid) => bid.view.group === "MINE" || (bid.view.group === "DONE" && !bid.paidAt)).reduce((sum, bid) => sum + Number(bid.agreedPrice), 0), paid = all.reduce((sum, bid) => sum + Number(bid.paidAmount || 0), 0);
  return <main className="pq cl-page" data-testid="my-parties">
    <h1 className="sr-only">Party Orders</h1>
    <dl className="pq-money"><div data-due><dt>You’ll receive</dt><dd>{saved.isPending ? "—" : rupees(earned, 0)}</dd></div><div><dt>Paid to you</dt><dd>{saved.isPending ? "—" : rupees(paid, 0)}</dd></div><i aria-hidden="true" /></dl>
    <DeviceAlerts />
    <div className="pq-groups" role="group" aria-label="Parties to show">{groups.map((group) => <button key={group.key} type="button" aria-pressed={current.key === group.key} data-now={(group.key === "ANSWER" && group.bids.length > 0) || undefined} onClick={() => setPicked(group.key)}><b>{group.bids.length}</b><span>{group.label}</span></button>)}</div>
    {saved.isError && <div className="pq-none" role="alert">Your parties couldn’t be loaded.<button type="button" onClick={() => saved.refetch()}>Try again</button></div>}
    {saved.isPending ? <div className="pq-list" role="status" aria-label="Loading parties"><div className="cl-ghost" /><div className="cl-ghost" /></div>
      : current.bids.length ? <div className="pq-list">{current.bids.map((bid) => <PartyCard key={bid.id} bid={bid} locationId={locationId} />)}</div>
        : !saved.isError && <div className="pq-none">{all.length ? EMPTY[current.key] : "When Bro & Bro has a party order for you, it shows up here. You send your price, and you’re free to say no."}</div>}
  </main>;
}
MyParties.propTypes = { locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired };

function PartyCard({ bid, locationId }) {
  const client = useQueryClient(), [asking, setAsking] = useState(null), day = dayOf(bid), { view } = bid, closed = view.group === "CLOSED", guests = bid.numberOfPeople || 1;
  const refresh = () => [["my-party-bids", locationId], ["party-bids-waiting", locationId]].forEach((queryKey) => client.invalidateQueries({ queryKey }));
  const act = useMutation({ mutationFn: ({ run }) => run(), onSuccess: (_, { done }) => { refresh(); setAsking(null); toast.success(done, { position: "top-center" }); }, onError: refresh });
  const open = (what) => { act.reset(); setAsking(what); }, amount = bid.paidAmount ?? bid.agreedPrice ?? bid.price;
  return <>
    <article className="pq-card" data-event={sceneOf(bid.eventType)} data-closed={closed || undefined} data-testid="my-party">
      <header><EventScene event={bid.eventType} still /><div><h2 className="cl-name">{partyName(bid.eventType)}</h2><p>{day ? `${day.date}, ${day.time}` : "No date yet"}</p></div>{day && !closed && <b>{day.away}</b>}</header>
      <div className="pq-body">
        <div className="pq-who"><p className="po-state" data-tone={bid.paidAt ? "PAID" : view.tone}>{view.label}</p>{amount != null && !closed && <p><small>{bid.paidAt ? "You received" : bid.agreedPrice != null ? "You receive" : "Your price"}</small><strong>{rupees(amount)}</strong></p>}</div>
        <p className="pq-facts"><span><UsersIcon size={18} weight="fill" aria-hidden="true" />{bid.numberOfPeople} guests</span>{bid.venue && <span><MapPinIcon size={18} weight="fill" aria-hidden="true" />{bid.venue}</span>}</p>
        {bid.dishes && <p className="pq-dishes">{bid.dishes}</p>}
        {bid.specialNotes && !closed && <p className="pq-note">Customer: {bid.specialNotes}</p>}
        {bid.ourNote && !closed && <p className="pq-note">Bro &amp; Bro: {bid.ourNote}</p>}
        {closed && bid.reason && <p className="pq-note">{bid.reason}</p>}
        {bid.status === "ASKED" && !closed && <>{bid.replyBy && <p className="cl-soft">Answer by {when(bid.replyBy)}</p>}<div className="pq-two"><button type="button" className="pq-plain" onClick={() => open("no")}>No, thanks</button><button type="button" className="cl-go" onClick={() => open("price")}>Send my price</button></div></>}
        {bid.status === "PRICED" && !closed && <div className="pq-two"><button type="button" className="pq-plain" onClick={() => open("no")}>Withdraw</button><button type="button" className="pq-plain" onClick={() => open("price")}>Change my price</button></div>}
        {bid.status === "CHOSEN" && !closed && <div className="pq-check"><p>Bro &amp; Bro gives you this party for <b>{rupees(bid.agreedPrice)}</b>.{bid.price != null && Number(bid.price) !== Number(bid.agreedPrice) ? ` You asked for ${rupees(bid.price)}.` : ""}</p><div className="pq-two"><button type="button" className="pq-plain" onClick={() => open("no")}>I can’t</button><button type="button" className="cl-go" onClick={() => open("accept")}>Accept</button></div></div>}
        {bid.status === "ACCEPTED" && !closed && <>{bid.customerPhone && <div className="pq-foot"><a href={`tel:${bid.customerPhone}`}><PhoneIcon size={18} weight="fill" aria-hidden="true" />Call {bid.customerName || "the customer"}</a></div>}{bid.booked ? <button type="button" className={day?.days > 0 ? "pq-plain" : "cl-go"} onClick={() => open("delivered")}>Food delivered</button> : <p className="cl-soft">Waiting for the customer to confirm the booking. Don’t buy ingredients yet.</p>}</>}
        {bid.status === "DELIVERED" && <p className="cl-soft">{bid.paidAt ? `${rupees(bid.paidAmount)} paid. Bank reference ${bid.paidReference}.` : "Bro & Bro pays you next."}</p>}
      </div>
    </article>
    {asking && <Answer what={asking} bid={bid} guests={guests} day={day} busy={act.isPending} error={act.isError ? act.error?.response?.data?.message || "That didn’t go through. Please try again." : ""} go={act.mutate} onClose={() => setAsking(null)} />}
  </>;
}
PartyCard.propTypes = { bid: PropTypes.object.isRequired, locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired };

function Answer({ what, bid, guests, day, busy, error, go, onClose }) {
  const [price, setPrice] = useState(bid.price == null ? "" : String(Number(bid.price))), [note, setNote] = useState(what === "price" ? bid.operatorNote || "" : ""), [wrong, setWrong] = useState(""), amount = priceNumber(price);
  const steps = {
    price: { title: "Your price", text: `${partyName(bid.eventType)} for ${guests}${day ? ` on ${day.short}` : ""}`, button: amount ? `Send ${rupees(amount)}` : "Send my price", run: () => { if (!amount) { setWrong("Enter your price for the whole party."); return; } go({ done: "Price sent to Bro & Bro", run: () => sendPartyPrice(bid.id, amount, note.trim() || undefined) }); } },
    accept: { title: `Do this party for ${rupees(bid.agreedPrice)}?`, text: `Once you accept, you prepare all the food for ${guests} guests and deliver it on time${day ? `, on ${day.date} at ${day.time}` : ""}.`, button: "Yes, I’ll do it", run: () => go({ done: "It’s yours", run: () => acceptParty(bid.id, Number(bid.agreedPrice)) }) },
    no: { title: bid.status === "PRICED" ? "Withdraw your price?" : "Say no to this party?", text: "Bro & Bro will ask someone else.", button: "Yes, say no", run: () => go({ done: "Bro & Bro knows", run: () => declineParty(bid.id, note.trim() || undefined) }) },
    delivered: { title: "Is all the food delivered?", text: day?.days > 0 ? `The party is on ${day.date}. Do this only once the food has reached them.` : "Bro & Bro then pays you.", button: "Yes, delivered", run: () => go({ done: "Marked as delivered", run: () => markMyPartyDelivered(bid.id) }) },
  }, step = steps[what], problem = wrong || error;
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}><DialogContent className="pr-dialog po-dialog" data-event={sceneOf(bid.eventType)}>
    <form noValidate onSubmit={(event) => { event.preventDefault(); step.run(); }}><div className="pr-body"><DialogTitle>{step.title}</DialogTitle><DialogDescription>{step.text}</DialogDescription>
      {what === "price" && <><label className="pr-field">For the whole party<input className="pr-amount" autoFocus inputMode="decimal" placeholder="₹0" value={price} onChange={(event) => { setWrong(""); setPrice(digits(event.target.value)); }} /></label>
        <p className="po-each" aria-live="polite">{amount ? <><b>{rupees(amount / guests)}</b> for each guest. You receive <b>{rupees(amount)}</b>, after all deductions.</> : "This is the final amount you receive, after all deductions."}</p></>}
      {(what === "price" || what === "no") && <label className="pr-field">{what === "price" ? "What’s included" : "Reason"} <small>Optional</small><textarea rows={2} maxLength={1000} value={note} placeholder={what === "price" ? "Such as: plates, delivery and two serving staff" : ""} onChange={(event) => setNote(event.target.value)} /></label>}
      {problem && <p className="pr-error" role="alert">{problem}</p>}
      <div className="pq-two"><button type="button" className="pq-plain" disabled={busy} onClick={onClose}>Back</button><button type="submit" className="cl-go" disabled={busy}>{busy ? "Saving…" : step.button}</button></div></div></form>
  </DialogContent></Dialog>;
}
Answer.propTypes = { what: PropTypes.string.isRequired, bid: PropTypes.object.isRequired, guests: PropTypes.number.isRequired, day: PropTypes.object, busy: PropTypes.bool, error: PropTypes.string, go: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
