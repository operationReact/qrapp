import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { ArrowCounterClockwiseIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import ItemPricing from "@/components/admin/ItemPricing";
import { pricingChange } from "@/lib/itemPricing";
import { isChanged, money, numbersOf, pricingForm, reviewError, suggestionFrom } from "@/lib/menuReviews";
import { closeMenuReview, emailMenuReview, putMenuLive, saveSuggestion } from "@/services/menu-review-service";

/** "₹50, 40%" for one side of a change. */
const Numbers = ({ cost, profit }) => <span className="mr-numbers">{money(cost)}<small>cost</small>{profit}%<small>profit</small></span>;
Numbers.propTypes = { cost: PropTypes.number.isRequired, profit: PropTypes.number.isRequired };

function Sheet({ title, busy, onClose, children }) {
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mr-sheet sm:max-w-md" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">{title}</DialogTitle></header>{children}
    </DialogContent>
  </Dialog>;
}
Sheet.propTypes = { title: PropTypes.string.isRequired, busy: PropTypes.bool, onClose: PropTypes.func.isRequired, children: PropTypes.node };

/** One item: the same pricing dial as the menu editor, starting from what the operator sent. */
export function ItemSheet({ review, item, onDone, onClose }) {
  const { terms } = review, [form, setForm] = useState(() => pricingForm(item, terms)), [note, setNote] = useState(item.note || ""), [problem, setProblem] = useState("");
  const change = key => event => { setProblem(""); const { value } = event.target; setForm(current => pricingChange(current, key, value, item.gstRate, terms)); };
  const save = useMutation({ mutationFn: suggestion => saveSuggestion(review.id, item.id, suggestion), onSuccess: () => onDone("Saved") });
  const submit = () => { const { suggestion, problem: found } = suggestionFrom(form, note); setProblem(found || ""); if (suggestion) save.mutate(suggestion); };
  const asSent = pricingForm(item, terms, true), moved = ["price", "estimatedCost", "targetProfit"].some(key => form[key] !== asSent[key]);
  return <Sheet title={item.name} busy={save.isPending} onClose={onClose}>
    <div className="pf-body mr-item">
      <div className="mr-sent"><span>They sent</span><Numbers cost={Number(item.cost)} profit={Number(item.profitPercent)} />
        {moved && <button type="button" onClick={() => { setProblem(""); setForm(asSent); }}><ArrowCounterClockwiseIcon weight="bold" />Use theirs</button>}</div>
      <ItemPricing form={form} terms={terms} gstRate={Number(item.gstRate)} onCost={change("estimatedCost")} onProfit={change("targetProfit")} onPrice={change("price")} />
      <label className="kh-field">Note for the operator (optional)<textarea maxLength={500} placeholder="Such as: other counters sell this for ₹80" value={note} onChange={e => setNote(e.target.value)} /></label>
    </div>
    {(problem || save.isError) && <p role="alert" className="iv-alert">{problem || reviewError(save.error, "That didn't save. Try again.")}</p>}
    <footer className="iv-foot"><button type="button" className="kh-btn kh-go" disabled={save.isPending} onClick={submit}>{save.isPending ? "Saving…" : "Save"}</button></footer>
  </Sheet>;
}
ItemSheet.propTypes = { review: PropTypes.object.isRequired, item: PropTypes.object.isRequired, onDone: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };

/** Exactly what the operator will read, before it goes. */
export function EmailSheet({ review, onDone, onClose }) {
  const [to, setTo] = useState(review.email || ""), changes = review.items.filter(isChanged);
  const send = useMutation({ mutationFn: () => emailMenuReview(review.id, to.trim()), onSuccess: () => onDone("Email sent") });
  return <Sheet title="Email the changes" busy={send.isPending} onClose={onClose}>
    <form id="review-email" className="pf-body mr-item" onSubmit={e => { e.preventDefault(); if (!send.isPending) send.mutate(); }}>
      <label className="kh-field">Operator&apos;s email<input type="email" required maxLength={254} autoComplete="off" value={to} onChange={e => setTo(e.target.value)} /></label>
      <ul className="mr-changes">{changes.map(item => { const { cost, profit } = numbersOf(item), same = cost === Number(item.cost) && profit === Number(item.profitPercent); return <li key={item.id}>
        <b>{item.name}</b>{!same && <div><Numbers cost={Number(item.cost)} profit={Number(item.profitPercent)} /><ArrowRightIcon weight="bold" aria-label="to" /><Numbers cost={cost} profit={profit} /></div>}
        {item.note && <p>{item.note}</p>}</li>; })}</ul>
      <p className="kh-note">Selling prices and Bro &amp; Bro fees are not in the email.</p>
    </form>
    {send.isError && <p role="alert" className="iv-alert">{reviewError(send.error, "The email didn't go. Try again.")}</p>}
    <footer className="iv-foot"><button type="submit" form="review-email" className="kh-btn kh-go" disabled={send.isPending}>{send.isPending ? "Sending…" : "Send email"}</button></footer>
  </Sheet>;
}
EmailSheet.propTypes = { review: PropTypes.object.isRequired, onDone: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };

export function LiveSheet({ review, onDone, onClose }) {
  const ours = review.items.filter(item => { const { cost, profit } = numbersOf(item); return cost !== Number(item.cost) || profit !== Number(item.profitPercent); }), count = review.items.length;
  const live = useMutation({ mutationFn: () => putMenuLive(review.id), onSuccess: () => onDone("The menu is live") });
  return <Sheet title={`Put ${count} ${count === 1 ? "item" : "items"} on the menu?`} busy={live.isPending} onClose={onClose}>
    <div className="pf-body mr-item"><p className="mr-say">Customers at {review.locationName} will see these prices right away. Items already on the menu get their new price.</p>
      {ours.length > 0 && <p className="mr-warn">{ours.length === 1 ? "1 item uses" : `${ours.length} items use`} your numbers instead of the operator&apos;s. {review.status === "SENT" ? "Check that they agreed." : "They haven't been emailed about this."}</p>}</div>
    {live.isError && <p role="alert" className="iv-alert">{reviewError(live.error, "The menu didn't change. Try again.")}</p>}
    <footer className="iv-foot"><button type="button" className="kh-btn" disabled={live.isPending} onClick={onClose}>Not yet</button><button type="button" className="kh-btn kh-go" disabled={live.isPending} onClick={() => live.mutate()}>{live.isPending ? "Saving…" : "Put on menu"}</button></footer>
  </Sheet>;
}
LiveSheet.propTypes = EmailSheet.propTypes;

export function CloseSheet({ review, onDone, onClose }) {
  const close = useMutation({ mutationFn: () => closeMenuReview(review.id), onSuccess: () => onDone("Review closed") });
  return <Sheet title="Close this review?" busy={close.isPending} onClose={onClose}>
    <div className="pf-body mr-item"><p className="mr-say">The menu stays as it is, and {operatorWord(review)} can send a new sheet. You can&apos;t open this one again for changes.</p></div>
    {close.isError && <p role="alert" className="iv-alert">{reviewError(close.error, "That didn't work. Try again.")}</p>}
    <footer className="iv-foot"><button type="button" className="kh-btn" disabled={close.isPending} onClick={onClose}>Keep it</button><button type="button" className="kh-btn kh-go" disabled={close.isPending} onClick={() => close.mutate()}>Close review</button></footer>
  </Sheet>;
}
CloseSheet.propTypes = EmailSheet.propTypes;
const operatorWord = review => review.terms?.operatorName || "the operator";
