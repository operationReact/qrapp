import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { PencilSimpleIcon, XIcon } from "@phosphor-icons/react";
import { changeOf } from "@/lib/partnerSuggestions";

const item = PropTypes.shape({ key: PropTypes.string, part: PropTypes.number, want: PropTypes.string, why: PropTypes.string });
const NEW_POINT = "A new point";

/** The whole agreement, part by part. Each part can be asked to change. */
export function Agreement({ parts, items, changed, onOpen, onRemove, onAdd }) {
  const mine = Object.fromEntries(items.map(entry => [entry.key, entry]));
  return <><article className="po-terms">{parts.map(part => { const own = mine[part.index]; return <section key={part.index}>
    <div className="po-part">{part.heading ? <h3>{part.heading}</h3> : <span />}{changed.includes(part.text) ? <span className="po-tag is-yes">Updated</span> : null}{!own && <button type="button" className="po-link" aria-label={`Suggest a change to ${part.heading || "this part"}`} onClick={() => onOpen(part)}><PencilSimpleIcon weight="bold" />Suggest</button>}</div>
    <p>{part.text}</p>{own && <Mine entry={own} onEdit={() => onOpen(part)} onRemove={() => onRemove(own.key)} />}</section>; })}</article>
    {items.filter(entry => entry.part == null).map(entry => <Mine key={entry.key} entry={entry} title={NEW_POINT} onEdit={() => onAdd(entry)} onRemove={() => onRemove(entry.key)} />)}
    <button type="button" className="po-add" onClick={() => onAdd()}>Something missing? Suggest a new point</button></>;
}
Agreement.propTypes = { parts: PropTypes.array.isRequired, items: PropTypes.arrayOf(item).isRequired, changed: PropTypes.arrayOf(PropTypes.string).isRequired, onOpen: PropTypes.func.isRequired, onRemove: PropTypes.func.isRequired, onAdd: PropTypes.func.isRequired };

export function Mine({ entry, title = "Your suggestion", onEdit, onRemove }) {
  return <div className="po-mine"><b>{title}</b><p>{entry.want}</p><div><button type="button" className="po-link" onClick={onEdit}>Edit</button><button type="button" className="po-link" onClick={onRemove}>Remove</button></div></div>;
}
Mine.propTypes = { entry: item.isRequired, title: PropTypes.string, onEdit: PropTypes.func.isRequired, onRemove: PropTypes.func.isRequired };

/** One suggestion, in the partner's own words. */
export function SuggestDialog({ part, entry, onSave, onClose }) {
  const dialog = useRef(null), [want, setWant] = useState(entry?.want || ""), [why, setWhy] = useState(entry?.why || "");
  useEffect(() => { const box = dialog.current; box.showModal(); return () => box.close(); }, []);
  return <dialog ref={dialog} className="po-code po-suggest" aria-labelledby="po-suggest-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <form noValidate onSubmit={event => { event.preventDefault(); if (want.trim()) onSave(want.trim(), why.trim()); }}>
      <button type="button" className="po-close" aria-label="Close" onClick={onClose}><XIcon weight="bold" /></button>
      <div><h2 id="po-suggest-title">{part ? "Suggest a change" : "Suggest a new point"}</h2><p>{part ? part.heading : "Tell us what the agreement should also say."}</p></div>
      {part && <div><span className="po-label">What it says now</span><div className="po-now" tabIndex={0} role="region" aria-label="What it says now">{part.text}</div></div>}
      <label className="po-field">{part ? "What would you like instead?" : "What should it say?"}<textarea rows={3} maxLength={1000} placeholder="Write it in your own words" value={want} onChange={event => setWant(event.target.value)} /></label>
      <label className="po-field">Why? (optional)<textarea rows={2} maxLength={500} value={why} onChange={event => setWhy(event.target.value)} /></label>
      <button type="submit" className="po-main" disabled={!want.trim()}>{entry ? "Save" : "Add suggestion"}</button>
    </form>
  </dialog>;
}
SuggestDialog.propTypes = { part: PropTypes.object, entry: item, onSave: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };

/** The last look before they go to Bro & Bro together. */
export function ReviewSuggestions({ items, parts, onEdit, onRemove }) {
  return <><p className="po-lead is-small">{items.length === 1 ? "Check it, then send it to us." : "Check them, then send them to us together."}</p>
    {items.map(entry => <article key={entry.key} className="po-card"><b>{nameOf(entry, parts)}</b><p>{entry.want}</p>{entry.why && <p className="po-small">Why: {entry.why}</p>}<div className="po-acts"><button type="button" className="po-link" onClick={() => onEdit(entry)}>Edit</button><button type="button" className="po-link" onClick={() => onRemove(entry.key)}>Remove</button></div></article>)}
    <p className="po-note">We&apos;ll email our reply to you. You sign after that, so you always sign the final wording.</p></>;
}
ReviewSuggestions.propTypes = { items: PropTypes.arrayOf(item).isRequired, parts: PropTypes.array.isRequired, onEdit: PropTypes.func.isRequired, onRemove: PropTypes.func.isRequired };
const nameOf = (entry, parts) => entry.part == null ? NEW_POINT : parts[entry.part]?.heading || "Part of the agreement";

/** They sent their suggestions and wait for us. */
export function WaitingForReply({ first, email, suggestions }) {
  return <><p className="po-lead is-small">Thank you{first && `, ${first}`}. We&apos;ll read each one and email our reply to <b>{email}</b>.</p>
    <ol className="po-way"><li className="was">You sent them</li><li className="now" aria-current="step">We reply</li><li>You sign</li></ol>
    <div><h2>What you suggested</h2><ul className="po-sent">{suggestions.map(entry => <li key={entry.id}><b>{entry.heading || NEW_POINT}</b><p>{entry.want}</p></li>)}</ul></div>
    <p className="po-small">You can close this page. The link in your email stays open until we reply.</p></>;
}
WaitingForReply.propTypes = { first: PropTypes.string, email: PropTypes.string, suggestions: PropTypes.array.isRequired };

/** What we answered: the changed words for the ones we agreed to, and our reason for the others. */
export function OurReply({ suggestions }) {
  const agreed = suggestions.filter(entry => entry.status === "AGREED").length;
  return <><div className="po-offer is-free"><b>We&apos;ve replied to your {suggestions.length === 1 ? "suggestion" : `${suggestions.length} suggestions`}</b><span>{agreed ? "The agreement below is up to date, and we've signed the new wording." : "The agreement below hasn't changed."}</span></div>
    {[...suggestions].sort((a, b) => (a.status === "AGREED" ? 0 : 1) - (b.status === "AGREED" ? 0 : 1)).map(entry => { const yes = entry.status === "AGREED"; return <article key={entry.id} className="po-card"><div className="po-card-head"><b>{entry.heading || NEW_POINT}</b><span className={`po-tag ${yes ? "is-yes" : ""}`}>{yes ? "Agreed" : "Not changed"}</span></div>
      {yes ? <Change before={entry.oldText || ""} after={entry.newText} /> : <><p>You asked: {entry.want}</p><p className="po-note"><b>Bro &amp; Bro:</b> {entry.reply}</p></>}</article>; })}</>;
}
OurReply.propTypes = { suggestions: PropTypes.array.isRequired };

export function Change({ before, after }) {
  if (!before) return <p className="po-change"><ins>{after}</ins></p>;
  const { lead, removed, added, tail } = changeOf(before, after);
  return <p className="po-change">{lead}{removed && <><del>{removed}</del> </>}{added && <><ins>{added}</ins> </>}{tail}</p>;
}
Change.propTypes = { before: PropTypes.string.isRequired, after: PropTypes.string.isRequired };
