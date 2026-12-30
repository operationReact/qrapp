import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { ArrowCounterClockwiseIcon, SealCheckIcon, TrashIcon } from "@phosphor-icons/react";
import { isVendor, pricingChange, shareProblem, usualShare } from "@/lib/itemPricing";
import { isOpen, money, movedNumbers, pricingForm, readNumbers, reviewError } from "@/lib/menuReviews";
import { approveItems, askAboutItem, rejectItem } from "@/services/menu-review-service";
import { PricePanel } from "./PricePanel";
import { Sheet, Status, Talk } from "./ReviewParts";

const REASONS = ["The making cost looks high.", "The profit looks high for this item.", "What size or quantity is this?"];

/** One item, for a super admin: everything about its price, what was said, and the decision. */
export function DecideSheet({ review, item, onDone, onDelete, onClose }) {
  const { terms } = review, who = isVendor(terms) ? "operator" : "admin", start = pricingForm(item, terms), [form, setForm] = useState(start), [stamped, setStamped] = useState(false), [writing, setWriting] = useState(null), [message, setMessage] = useState(""), [problem, setProblem] = useState("");
  const moved = movedNumbers(form, item), price = Number(form.price), open = isOpen(item);
  const live = item.status === "APPROVED" && item.priceNow != null ? { ...start, price: String(Number(item.priceNow)) } : start;
  const change = key => event => { setProblem(""); const { value } = event.target; setForm(current => pricingChange(current, key, value, item.gstRate, terms)); };
  const act = useMutation({ mutationFn: ({ run }) => run(), onSuccess: (_, { said, stamp }) => {
    if (!stamp || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { onDone(said); return; }
    setStamped(true); setTimeout(() => onDone(said), 950);
  } }), busy = act.isPending || stamped;
  const approve = () => {
    if (!(price > 0)) { setProblem("Enter a selling price."); return; }
    if (shareProblem(form.share)) { setProblem(shareProblem(form.share)); return; }
    act.mutate({ stamp: true, said: `${item.name} is on the menu`, run: () => approveItems(review.id, [{ id: item.id, sellingPrice: form.autoPrice ? null : price, ...(isVendor(terms) && { sharePercent: Number(form.share || usualShare(terms)) }) }]) });
  };
  const send = () => {
    if (!message.trim()) { setProblem("Write a short reason."); return; }
    if (writing === "reject") { act.mutate({ said: "Rejected", run: () => rejectItem(review.id, item.id, message.trim()) }); return; }
    const { numbers, problem: wrong } = moved ? readNumbers(form.estimatedCost, form.targetProfit) : { numbers: {} };
    if (wrong) { setProblem(wrong); return; }
    act.mutate({ said: `Sent to the ${who}`, run: () => askAboutItem(review.id, item.id, { message: message.trim(), ...numbers }) });
  };
  const write = kind => { setProblem(""); act.reset(); setWriting(kind); };
  return <Sheet title={item.name} busy={busy} onClose={onClose}>
    {stamped && <div className="mr-stamp" role="status"><span><SealCheckIcon weight="fill" aria-hidden="true" />Approved</span></div>}
    <div className="pf-body mr-item">
      <div className="mr-sent"><Status item={item} /><span>They sent {money(item.cost)} + {Number(item.profitPercent)}% of cost</span>
        {open && (moved || form.price !== start.price || (form.share ?? "") !== (start.share ?? "")) && <button type="button" onClick={() => { setProblem(""); setForm(pricingForm(item, terms)); }}><ArrowCounterClockwiseIcon weight="bold" />{moved ? "Use theirs" : "Reset"}</button>}</div>
      {item.description && <p className="mr-about">{item.description}</p>}
      <Talk messages={item.messages} them={who === "admin" ? "Admin" : "Operator"} />
      {writing ? <div className="mr-write">
        <h3>{writing === "reject" ? "Why not?" : moved ? `Suggest ${money(form.estimatedCost || 0)} cost, profit ${form.targetProfit || 0}% of cost` : `Ask the ${who} why`}</h3>
        {writing === "ask" && <div className="pf-chips">{REASONS.map(reason => <button key={reason} type="button" className="pf-chip" onClick={() => { setProblem(""); setMessage(current => (current ? `${current} ${reason}` : reason)); }}>{reason}</button>)}</div>}
        <label className="kh-field">{writing === "reject" ? `The ${who} will read this` : "Your question"}<textarea autoFocus maxLength={1000} value={message} onChange={e => { setProblem(""); setMessage(e.target.value); }} /></label></div>
        : <PricePanel form={open ? form : live} terms={terms} gstRate={Number(item.gstRate)} onChange={open ? change : undefined} />}
    </div>
    {(problem || act.isError) && <p role="alert" className="iv-alert">{problem || reviewError(act.error, "That didn't work. Try again.")}</p>}
    {writing ? <footer className="iv-foot"><button type="button" className="kh-btn" disabled={busy} onClick={() => write(null)}>Back</button><button type="button" className="kh-btn kh-go" disabled={busy} onClick={send}>{act.isPending ? "Sending…" : writing === "reject" ? "Reject" : "Send"}</button></footer>
      : <footer className="iv-foot mr-decide">{open && moved && <p>You changed the {who}&apos;s numbers, so they need to agree first.</p>}
        <button type="button" className="kh-btn mr-bin" data-wide={!open || undefined} aria-label="Delete" disabled={busy} onClick={() => onDelete(item)}><TrashIcon weight="bold" />{!open && "Delete"}</button>
        {open && <><button type="button" className="kh-btn" disabled={busy} onClick={() => write("reject")}>Reject</button><button type="button" className={`kh-btn ${moved ? "kh-go" : ""}`} disabled={busy} onClick={() => write("ask")}>{moved ? "Suggest these" : "Ask why"}</button></>}
        {open && !moved && <button type="button" className="kh-btn kh-go" disabled={busy} onClick={approve}>{act.isPending ? "Saving…" : `Approve${price > 0 ? ` at ${money(price)}` : ""}`}</button>}</footer>}
  </Sheet>;
}
DecideSheet.propTypes = { review: PropTypes.object.isRequired, item: PropTypes.object.isRequired, onDone: PropTypes.func.isRequired, onDelete: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };

export function ApproveAllSheet({ review, items, onDone, onClose }) {
  const act = useMutation({ mutationFn: () => approveItems(review.id, items.map(({ id }) => ({ id, sellingPrice: null }))), onSuccess: () => onDone(`${items.length} ${items.length === 1 ? "item is" : "items are"} on the menu`) });
  return <Sheet title={`Approve ${items.length} ${items.length === 1 ? "item" : "items"}?`} busy={act.isPending} onClose={onClose}>
    <div className="pf-body mr-item"><p className="mr-say">Customers at {review.locationName} will see {items.length === 1 ? "it" : "them"} right away, at the {items.length === 1 ? "price" : "prices"} shown.{isVendor(review.terms) && " The operator is paid the cost and profit they sent."}</p></div>
    {act.isError && <p role="alert" className="iv-alert">{reviewError(act.error, "Nothing was approved. Try again.")}</p>}
    <footer className="iv-foot"><button type="button" className="kh-btn" disabled={act.isPending} onClick={onClose}>Not yet</button><button type="button" className="kh-btn kh-go" disabled={act.isPending} onClick={() => act.mutate()}>{act.isPending ? "Saving…" : "Approve"}</button></footer>
  </Sheet>;
}
ApproveAllSheet.propTypes = { review: PropTypes.object.isRequired, items: PropTypes.array.isRequired, onDone: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
