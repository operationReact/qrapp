import { useState } from "react";
import PropTypes from "prop-types";
import { ArrowLeftIcon, CheckIcon, SidebarIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import "@/styles/operators.css";

/** The page's own heading: the menu button, or a way back. */
export function Top({ crumb, title, onBack, children }) {
  const { toggleSidebar } = useSidebar();
  return <header className="fco-top"><div>{onBack ? <button type="button" className="fco-ico" aria-label="Back" onClick={onBack}><ArrowLeftIcon weight="bold" /></button> : <button type="button" className="fco-ico" data-quiet aria-label="Toggle navigation" onClick={toggleSidebar}><SidebarIcon /></button>}<span><small>{crumb}</small><h1>{title}</h1></span>{children}</div></header>;
}
Top.propTypes = { crumb: PropTypes.string.isRequired, title: PropTypes.string.isRequired, onBack: PropTypes.func, children: PropTypes.node };

export function Sheet({ title, note, onClose, busy, onSubmit, footer, children }) {
  const inside = <><div className="fco-in">{children}</div>{footer && <footer>{footer}</footer>}</>;
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="fco fco-sheet sm:max-w-lg" initialFocus={false}><header><DialogTitle>{title}</DialogTitle>{note && <p className="fco-soft">{note}</p>}</header>{onSubmit ? <form noValidate onSubmit={event => { event.preventDefault(); onSubmit(); }}>{inside}</form> : inside}</DialogContent></Dialog>;
}
Sheet.propTypes = { title: PropTypes.node.isRequired, note: PropTypes.node, onClose: PropTypes.func.isRequired, busy: PropTypes.bool, onSubmit: PropTypes.func, footer: PropTypes.node, children: PropTypes.node };

export const Go = ({ children, pending, wait = "Wait…", ...more }) => <button type="submit" className="fco-btn" data-go {...more} disabled={more.disabled || pending}>{pending ? wait : children}</button>;
Go.propTypes = { wait: PropTypes.string, children: PropTypes.node.isRequired, pending: PropTypes.bool, disabled: PropTypes.bool };

export function Field({ label, hint, error, prefix, suffix, children, ...input }) {
  return <label className="fco-field" data-pre={prefix ? true : undefined}>{label}<span>{children || <input autoComplete="off" aria-invalid={Boolean(error) || undefined} {...input} />}{(prefix || suffix) && <i aria-hidden="true">{prefix || suffix}</i>}</span>{error ? <em role="alert">{error}</em> : hint && <small>{hint}</small>}</label>;
}
Field.propTypes = { label: PropTypes.string.isRequired, hint: PropTypes.node, error: PropTypes.string, prefix: PropTypes.string, suffix: PropTypes.string, children: PropTypes.node };

/** Choosing one from a short list. */
export const Picks = ({ label, value, options, onChange }) => <div className="fco-picks" role="radiogroup" aria-label={label}>{options.map(row => <button key={String(row.id)} type="button" role="radio" className="fco-pick" aria-checked={value === row.id} onClick={() => onChange(row.id)}><i aria-hidden="true" /><span><b>{row.name}</b>{row.text && <small>{row.text}</small>}</span></button>)}</div>;
Picks.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.any, options: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

export const Check = ({ checked, onChange, children }) => <button type="button" role="checkbox" className="fco-check" aria-checked={checked} onClick={() => onChange(!checked)}><i aria-hidden="true"><CheckIcon weight="bold" /></i><span>{children}</span></button>;
Check.propTypes = { checked: PropTypes.bool.isRequired, onChange: PropTypes.func.isRequired, children: PropTypes.node };

export const Chips = ({ label, value, options, onChange }) => <div className="fco-chips" role="group" aria-label={label}>{options.map(([key, name, count, tone]) => <button key={key} type="button" data-tone={tone} aria-pressed={value === key} onClick={() => onChange(key)}>{name}{count !== undefined && <span>{count}</span>}</button>)}</div>;
Chips.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.string, options: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

export const Tabs = ({ label, value, options, onChange }) => <div className="fco-seg" role="group" aria-label={label}>{options.map(([key, name, count]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{name}{count !== undefined && <span>{count}</span>}</button>)}</div>;
Tabs.propTypes = Chips.propTypes;

export const Steps = ({ at, label }) => <ol className="fco-steps" aria-label={`Step ${at} of 5, ${label}`}>{[1, 2, 3, 4, 5].map(step => <li key={step} data-on={step <= at || undefined} />)}</ol>;
Steps.propTypes = { at: PropTypes.number.isRequired, label: PropTypes.string.isRequired };

export const Avatar = ({ name, big }) => <i className="fco-av" data-big={big || undefined} aria-hidden="true">{(name || "?").trim()[0]?.toUpperCase()}</i>;
Avatar.propTypes = { name: PropTypes.string, big: PropTypes.bool };

/** What saving will change, in plain words. */
export const Effects = ({ title = "When you save", rows }) => rows.length > 0 && <div className="fco-note">{title && <b>{title}</b>}<ul>{rows.map(text => <li key={text}>{text}</li>)}</ul></div>;
Effects.propTypes = { title: PropTypes.string, rows: PropTypes.array.isRequired };

/** A button that asks once more, in place, before money or a record changes. */
export function Ask({ label, question, yes, no = "Not now", main, disabled, pending, onYes }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="fco-btn" data-go={main || undefined} data-plain={!main || undefined} disabled={disabled || pending} onClick={() => setAsking(true)}>{pending ? "Wait…" : label}</button>;
  return <div className="fco-ask" role="alertdialog" aria-label={question}><p>{question}</p><button type="button" className="fco-btn" data-plain onClick={() => setAsking(false)}>{no}</button><button type="button" className="fco-btn" data-go disabled={disabled || pending} onClick={() => { setAsking(false); onYes(); }}>{yes || label}</button></div>;
}
Ask.propTypes = { label: PropTypes.string.isRequired, question: PropTypes.string.isRequired, yes: PropTypes.string, no: PropTypes.string, main: PropTypes.bool, disabled: PropTypes.bool, pending: PropTypes.bool, onYes: PropTypes.func.isRequired };

/** Loading, a failure with a way to try again, or the content. */
export function Ready({ query, what, children }) {
  if (query.isPending) return <p className="fco-card fco-none" role="status">Loading…</p>;
  if (query.isError) return <div className="fco-card fco-none" role="alert"><b>{what} couldn&apos;t be loaded</b><button type="button" className="fco-link" style={{ alignSelf: "center" }} onClick={() => query.refetch()}>Try again</button></div>;
  return children(query.data);
}
Ready.propTypes = { query: PropTypes.object.isRequired, what: PropTypes.string.isRequired, children: PropTypes.func.isRequired };
