import { useState } from "react";
import PropTypes from "prop-types";

/** A button that asks once more, in place, before it does something that matters. */
export function Ask({ label, question, yes, no = "Not now", main, plain, disabled, pending, onYes }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className={plain ? "xm-link" : "fco-btn"} data-go={main || undefined} disabled={disabled || pending} onClick={() => setAsking(true)}>{pending ? "Wait…" : label}</button>;
  return <div className="xm-ask" role="alertdialog" aria-label={question}><p>{question}</p><button type="button" onClick={() => setAsking(false)}>{no}</button><button type="button" data-go disabled={disabled || pending} onClick={() => { setAsking(false); onYes(); }}>{yes || label}</button></div>;
}
Ask.propTypes = { label: PropTypes.string.isRequired, question: PropTypes.string.isRequired, yes: PropTypes.string, no: PropTypes.string, main: PropTypes.bool, plain: PropTypes.bool, disabled: PropTypes.bool, pending: PropTypes.bool, onYes: PropTypes.func.isRequired };

/** Loading, a failure with a way to try again, or the content. */
export function Ready({ query, what, children }) {
  if (query.isPending) return <p className="xm-none" role="status">Loading…</p>;
  if (query.isError) return <p className="xm-none" role="alert"><b>{what} couldn&apos;t be loaded</b><button type="button" className="xm-link" onClick={() => query.refetch()}>Try again</button></p>;
  return children(query.data);
}
Ready.propTypes = { query: PropTypes.object.isRequired, what: PropTypes.string.isRequired, children: PropTypes.func.isRequired };
export const Initial = ({ name }) => <i className="fco-initial" aria-hidden="true">{(name || "?").trim()[0]?.toUpperCase()}</i>;
Initial.propTypes = { name: PropTypes.string };
