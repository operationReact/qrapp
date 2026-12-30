import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { XIcon } from "@phosphor-icons/react";

const day = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));

/** Sent to the invited person's own WhatsApp, so a colleague copied on the email can read everything but not sign. */
export function CodeDialog({ first, ending, code, busy, problem, onCode, onSign, onResend, onClose }) {
  const dialog = useRef(null), [wait, setWait] = useState(60);
  useEffect(() => { const box = dialog.current; box.showModal(); return () => box.close(); }, []);
  useEffect(() => { if (!wait) return undefined; const tick = setTimeout(() => setWait(n => n - 1), 1000); return () => clearTimeout(tick); }, [wait]);
  return <dialog ref={dialog} className="po-code" aria-labelledby="po-code-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form noValidate onSubmit={event => { event.preventDefault(); onSign(); }}>
      <button type="button" className="po-close" aria-label="Close" disabled={busy} onClick={onClose}><XIcon weight="bold" /></button>
      <h2 id="po-code-title">One last check{first && `, ${first}`}</h2>
      <p>Enter the code we sent on WhatsApp to the number ending {ending}. Only you can sign.</p>
      <input aria-label="6-digit code" className="po-digits" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-invalid={problem ? true : undefined} value={code} onChange={event => onCode(event.target.value.replace(/\D/g, ""))} />
      {problem && <p role="alert" className="po-bad">{problem}</p>}
      <button type="submit" className="po-main" disabled={busy}>{busy ? "One moment…" : "Confirm and sign"}</button>
      <button type="button" className="po-link" disabled={busy || wait > 0} onClick={() => { setWait(60); onResend(); }}>{wait > 0 ? `Send again in ${wait}s` : "Send the code again"}</button>
    </form>
  </dialog>;
}
CodeDialog.propTypes = { first: PropTypes.string, ending: PropTypes.string, code: PropTypes.string.isRequired, busy: PropTypes.bool, problem: PropTypes.string, onCode: PropTypes.func.isRequired, onSign: PropTypes.func.isRequired, onResend: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };

/** Our side, signed when the invitation went out. The signature is written when it comes into view. */
export function CompanySignature({ signer }) {
  const box = useRef(null), [seen, setSeen] = useState(false);
  useEffect(() => { const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setSeen(true); watch.disconnect(); } }, { threshold: .6 }); watch.observe(box.current); return () => watch.disconnect(); }, []);
  return <figure ref={box} className={`po-signed ${seen ? "is-seen" : ""}`}><figcaption>For and on behalf of</figcaption><strong>BRO&amp;BRO HOSPITALITY LLP</strong><img src={signer.signature} alt={`Signature of ${signer.name}`} />
    <dl><div><dt>Name</dt><dd>{signer.name}</dd></div><div><dt>Designation</dt><dd>{signer.title}</dd></div><div><dt>Date</dt><dd>{day(signer.signedAt)}</dd></div></dl></figure>;
}
CompanySignature.propTypes = { signer: PropTypes.object.isRequired };
