import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { CaretDownIcon, PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { blocksOf, bodyOf, clausesOf, titleProblem } from "@/lib/agreement";
import "@/styles/agreement.css";

/** An agreement as a document: a cover, a bar that says where you are, and its parts. With onChange, each part can be edited in place. below: what to show under a part. */
export function AgreementPaper({ title, between, status, body, onChange, onEditing, below, children }) {
  const { intro, clauses } = useMemo(() => clausesOf(body), [body]);
  const root = useRef(null), [at, setAt] = useState(0), [editing, setEditing] = useState(null);
  const parts = () => [...root.current.querySelectorAll("[data-part]")];

  // The part under the bar is the one being read, whether the page or a sheet is what scrolls.
  useEffect(() => {
    let waiting = 0;
    const look = () => { waiting = 0; if (!root.current) return; const line = root.current.querySelector(".ag-bar").getBoundingClientRect().bottom + 24, found = parts().findLastIndex(part => part.getBoundingClientRect().top <= line); setAt(Math.max(0, found)); };
    const scrolled = () => { waiting ||= requestAnimationFrame(look); };
    document.addEventListener("scroll", scrolled, { capture: true, passive: true });
    look();
    return () => { document.removeEventListener("scroll", scrolled, { capture: true }); cancelAnimationFrame(waiting); };
  }, [clauses.length]);
  useEffect(() => { onEditing?.(editing !== null); }, [editing, onEditing]);
  const jump = n => { const part = parts()[n]; part?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); part?.focus({ preventScroll: true }); };

  const save = (n, clause) => { const next = [...clauses]; if (clause) next[n] = clause; else next.splice(n, 1); onChange(bodyOf({ intro, clauses: next })); setEditing(null); };
  return <article className="ag" ref={root} aria-label="Agreement">
    <header className="ag-cover"><img src="/email/logo-white.png" alt="Bro & Bro" /><h2>{title}</h2>{between && <p>{between}</p>}{status && <span>{status}</span>}</header>
    {clauses.length > 0 && <div className="ag-bar"><i style={{ width: `${(Math.min(at, clauses.length - 1) + 1) / clauses.length * 100}%` }} />
      <label><b>{Math.min(at, clauses.length - 1) + 1}<small> of {clauses.length}</small></b><span className="sr-only">Go to a part</span><select value={Math.min(at, clauses.length - 1)} onChange={event => jump(Number(event.target.value))}>{clauses.map((clause, n) => <option key={n} value={n}>{clause.title}</option>)}</select><CaretDownIcon weight="bold" aria-hidden="true" /></label></div>}
    <div className="ag-body">
      {intro && <Words text={intro} />}
      {clauses.map((clause, n) => <section key={n} data-part={n} tabIndex={-1} className="ag-part">
        <span className="ag-number" aria-hidden="true">{n + 1}</span>
        {editing === n ? <EditPart clause={clause} onSave={next => save(n, next)} onCancel={() => setEditing(null)} onRemove={clauses.length > 1 ? () => save(n, null) : undefined} />
          : <><h3>{clause.title}</h3>{onChange && editing === null && <button type="button" className="ag-edit" aria-label={`Edit ${clause.title}`} onClick={() => setEditing(n)}><PencilSimpleIcon weight="bold" /></button>}<Words text={clause.text} />{below?.(n)}</>}
      </section>)}
      {onChange && clauses.length > 0 && (editing === clauses.length ? <section className="ag-part"><span className="ag-number" aria-hidden="true">{clauses.length + 1}</span><EditPart clause={{ title: "", text: "" }} onSave={next => save(clauses.length, next)} onCancel={() => setEditing(null)} /></section>
        : editing === null && <button type="button" className="ag-add" onClick={() => setEditing(clauses.length)}><PlusIcon weight="bold" />Add a part</button>)}
      {children}
    </div>
  </article>;
}
AgreementPaper.propTypes = { title: PropTypes.string.isRequired, between: PropTypes.node, status: PropTypes.string, body: PropTypes.string.isRequired, onChange: PropTypes.func, onEditing: PropTypes.func, below: PropTypes.func, children: PropTypes.node };

function Words({ text }) {
  return blocksOf(text).map((block, n) => block.type === "points" ? <ul key={n}>{block.items.map((item, i) => <li key={i}>{item}</li>)}</ul>
    : block.type === "sum" ? <p key={n} className="ag-sum">{block.text}</p>
      : block.type === "examples" ? <div key={n} className="ag-examples">{block.rows.map(row => <dl key={row.name}><div className="ag-dish"><dt>{row.name}</dt><dd>{row.credited}<small>final amount credited to {row.to}</small></dd></div>
        <div><dt>Making cost</dt><dd>{row.making}</dd></div><div><dt>Expected profit</dt><dd>{row.percent}</dd></div><div><dt>{row.whose} profit</dt><dd>{row.profit}</dd></div></dl>)}</div>
        : <p key={n}>{block.text}</p>);
}
Words.propTypes = { text: PropTypes.string.isRequired };

function EditPart({ clause, onSave, onCancel, onRemove }) {
  const [title, setTitle] = useState(clause.title), [text, setText] = useState(clause.text), [tried, setTried] = useState(false), [asking, setAsking] = useState(false), problem = titleProblem(title), area = useRef(null);
  useEffect(() => { const box = area.current; if (!box) return; box.style.height = "auto"; box.style.height = `${box.scrollHeight + 2}px`; }, [text]);
  return <div className="ag-form">
    <label>Name of this part<input type="text" maxLength={90} value={title} aria-invalid={tried && Boolean(problem) || undefined} onChange={event => setTitle(event.target.value)} /></label>{tried && problem && <p role="alert" className="ag-bad">{problem}</p>}
    <label>What it says<textarea ref={area} rows={4} value={text} aria-invalid={tried && !text.trim() || undefined} onChange={event => setText(event.target.value)} /></label>{tried && !text.trim() && <p role="alert" className="ag-bad">Write what this part says.</p>}
    <p className="ag-hint">Start a line with &quot;- &quot; to make it a point.</p>
    {asking ? <div className="ag-acts"><span>Remove this part?</span><button type="button" onClick={() => setAsking(false)}>Keep it</button><button type="button" className="is-bad" onClick={onRemove}>Remove</button></div>
      : <div className="ag-acts">{onRemove && <button type="button" className="is-bad" onClick={() => setAsking(true)}>Remove</button>}<button type="button" onClick={onCancel}>Cancel</button><button type="button" className="is-main" onClick={() => { setTried(true); if (!problem && text.trim()) onSave({ title, text }); }}>Done</button></div>}
  </div>;
}
EditPart.propTypes = { clause: PropTypes.object.isRequired, onSave: PropTypes.func.isRequired, onCancel: PropTypes.func.isRequired, onRemove: PropTypes.func };
