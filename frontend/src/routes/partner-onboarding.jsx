import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import axios from "axios";
import { ArrowLeftIcon, CameraIcon, DownloadSimpleIcon, XIcon } from "@phosphor-icons/react";
import { SignaturePad } from "@/components/SignaturePad";
import { Building } from "@/components/partner-onboarding/Building";
import { baseURL } from "@/services";
import { commissionWords } from "@/lib/partnerAdmin";
import { buildingStage, checkStep, chequePhoto, draftOf, EMPTY_ACCEPTANCE, joined, onboardingError, stepsFor, withoutBank } from "@/lib/partnerOnboarding";
import "@/styles/partner-onboarding.css";
import "@/styles/signature-pad.css";

export const Route = createFileRoute("/partner-onboarding")({ component: PartnerOnboarding });
// Its own client: this page works without signing in and must never send someone else's session.
const client = axios.create({ baseURL, timeout: 30000 }), prefix = "/api/public/partner-onboarding/";
const HEADINGS = { terms: "The agreement", company: "Your company", bank: "Bank details", accept: "Sign and open it" };
const NEXT = { company: "Next: company", bank: "Next: bank", accept: "Next: sign" };
const day = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));
const draftKey = data => `partner-onboarding-${data.offerHash?.slice(0, 16)}`;
const savedDraft = data => { try { return JSON.parse(localStorage.getItem(draftKey(data))) || {}; } catch { return {}; } };

function PartnerOnboarding() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") || "");
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  const [data, setData] = useState(null), [failure, setFailure] = useState(valid ? "" : "This link isn't complete. Open it again from the email."), [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState(EMPTY_ACCEPTANCE), [step, setStep] = useState("welcome"), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false), [justSigned, setJustSigned] = useState(false), [cut, setCut] = useState(false);
  const heading = useRef(null), moved = useRef(false);

  useEffect(() => {
    if (!valid) return undefined;
    let live = true;
    client.post(`${prefix}open`, { token }).then(({ data: found }) => {
      if (!live) return;
      // Kept in memory only, so the link isn't left in the address bar or history.
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setData(found);
      if (found.completed) setCut(true);
      else setForm(current => ({ ...current, ...Object.fromEntries(Object.entries(found.details).filter(([, value]) => value)), ...savedDraft(found), acceptedName: found.contactName || "" }));
    }).catch(error => { if (live) setFailure(onboardingError(error, "This page couldn't be loaded. Check your internet and try again.")); });
    return () => { live = false; };
  }, [token, valid, attempt]);
  useEffect(() => { if (moved.current) { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step, justSigned]);
  // The ribbon is seen whole for a moment, then their signature cuts it.
  useEffect(() => { if (!justSigned) return undefined; const wait = setTimeout(() => setCut(true), 650); return () => clearTimeout(wait); }, [justSigned]);

  const steps = data && !data.completed ? stepsFor(data) : [], index = steps.indexOf(step), paid = data?.ratePercent != null;
  const go = next => { moved.current = true; setProblem(null); setStep(next); };
  const set = (key, value) => { setProblem(null); setForm(current => ({ ...current, [key]: value })); };
  const field = (name, label, { full, hint, upper, ...input } = {}) => { const bad = problem?.field === name; return <label className={`po-field ${full ? "po-full" : ""}`}>{label}<input id={`po-${name}`} type="text" autoComplete="off" aria-invalid={bad || undefined} value={form[name]} onChange={e => set(name, upper ? e.target.value.toUpperCase() : e.target.value)} {...input} />{bad ? <span className="po-bad" role="alert">{problem.message}</span> : hint && <span>{hint}</span>}</label>; };
  async function download() {
    try {
      const file = (await client.post(`${prefix}document`, { token }, { responseType: "blob" })).data, url = URL.createObjectURL(file), a = document.createElement("a");
      a.href = url; a.download = data.completed ? "Bro and Bro partner agreement.pdf" : "Bro and Bro partner agreement for review.pdf"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { setProblem({ message: "The PDF couldn't be downloaded. Try again." }); }
  }
  async function pickCheque(event) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    try { set("cheque", await chequePhoto(file)); } catch { setProblem({ field: "cheque", message: "That photo couldn't be read. Take another one." }); }
  }
  async function sendCode() {
    setBusy(true); setProblem(null);
    try { await client.post(`${prefix}code`, { token }); setAsking(true); } catch (error) {
      const message = onboardingError(error, "The code wasn't sent. Try again.");
      // A code that went out a moment ago still works, so let them type it.
      if (error?.response?.data?.message === "resend_cooldown") setAsking(true);
      setProblem({ field: asking || error?.response?.data?.message === "resend_cooldown" ? "code" : undefined, message });
    } finally { setBusy(false); }
  }
  async function next(event) {
    event.preventDefault();
    if (busy) return;
    const found = checkStep(step, form, data);
    if (found) { setProblem(found); requestAnimationFrame(() => document.getElementById(`po-${found.field}`)?.focus()); return; }
    if (step === "company") try { localStorage.setItem(draftKey(data), JSON.stringify(draftOf(form))); } catch { /* Only a convenience. */ }
    if (step === "accept") await sendCode(); else go(steps[index + 1]);
  }
  async function sign() {
    if (busy) return;
    if (!/^\d{6}$/.test(form.code)) { setProblem({ field: "code", message: "Enter the 6 digits from WhatsApp." }); return; }
    setBusy(true); setProblem(null);
    try {
      await client.post(`${prefix}accept`, { ...form, token, offerHash: data.offerHash }, { timeout: 60000 });
      try { localStorage.removeItem(draftKey(data)); } catch { /* Nothing was kept. */ }
      setData(current => ({ ...current, completed: true, approved: false, mine: { name: form.acceptedName, picture: form.signature } }));
      setForm(EMPTY_ACCEPTANCE); setAsking(false); moved.current = true; setJustSigned(true);
    } catch (error) { set("code", ""); setProblem({ field: "code", message: onboardingError(error, "This wasn't sent. Try again.") }); } finally { setBusy(false); }
  }

  if (failure || !data) return <main className="po po-plain"><meta name="referrer" content="no-referrer" /><section className="po-stage"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" /><Building stage={0} /></section>
    <section className="po-sheet" role={failure ? undefined : "status"}>{failure ? <div className="po-body"><h1>We couldn&apos;t open this</h1><p>{failure}</p><p>Need help? Email <a href="mailto:admin@broandbro.in">admin@broandbro.in</a></p>{valid && <button type="button" className="po-main" onClick={() => { setFailure(""); setAttempt(n => n + 1); }}>Try again</button>}</div> : <div className="po-body"><p>Opening your invitation…</p></div>}</section></main>;

  const first = (data.contactName || "").trim().split(/\s+/)[0], name = first ? `, ${first}` : "";
  const view = data.completed ? "done" : step, big = view === "welcome" || view === "done", stage = view === "done" ? (cut ? 5 : 4) : buildingStage(step);
  const label = stage >= 5 ? "Your building with a busy food court on the ground floor" : "Your building, with the food court being set up on the ground floor";
  const wrong = problem && !problem.field && <p role="alert" className="po-bad">{problem.message}</p>;

  return <main className={`po ${big ? "is-big" : ""} is-${view}`}><meta name="referrer" content="no-referrer" />
    <section className="po-stage">
      <header className="po-top"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" />{view === "welcome" && data.contactName && <span>For {data.contactName}</span>}</header>
      <div className="po-title">
        {!big && <><div className="po-dots" aria-hidden="true">{steps.map((key, n) => <i key={key} className={`${n <= index ? "on" : ""} ${n === index ? "now" : ""}`} />)}</div><p>Step {index + 1} of {steps.length}</p></>}
        <h1 ref={heading} tabIndex={-1}>{view === "welcome" ? `${data.partnerName}, let’s open your food court.` : view === "done" ? (data.approved ? "Your partner account is open." : `We’re partners${name}.`) : HEADINGS[step]}</h1>
      </div>
      <Building stage={stage} label={label} />
    </section>

    {view === "welcome" ? <section className="po-sheet"><div className="po-body">
      <p className="po-lead">You give the space. We run the food court at <b>{joined(data.locations)}</b>.</p>
      {paid ? <div className="po-offer"><strong>{Number(data.ratePercent)}%</strong><span>is what you earn, {commissionWords(data.ratePercent, data.basis).replace(/^\S+ /, "")}.</span></div>
        : <div className="po-offer is-free"><b>What your people get</b><span>Fresh food, ordered and paid by phone. You get sales reports and one team to call.</span></div>}
      <ol className="po-plan"><li><b>Read the agreement</b><span>{data.companySigner ? "Already signed by us" : "Plain English"}</span></li><li><b>{data.bankKnown ? "Check your company" : "Add your company and bank"}</b><span>{data.bankKnown ? "One short page" : "Two short pages"}</span></li><li><b>Sign</b><span>With a WhatsApp code</span></li></ol></div>
      <footer className="po-foot"><button type="button" className="po-main" onClick={() => go("terms")}>Let&apos;s begin</button></footer></section>

      : view === "done" ? <section className="po-sheet"><div className="po-body">
        <p className="po-lead">{data.approved ? <>Sign in with <b>{data.phone}</b> and your password to see orders and sales.</> : <>Signed by both sides. A copy is on its way to your email.</>}</p>
        {data.mine && <div className="po-pair"><figure><img src={data.mine.picture} alt={`Signature of ${data.mine.name}`} /><figcaption>{data.partnerName}</figcaption></figure>{data.companySigner && <figure><img src={data.companySigner.signature} alt={`Signature of ${data.companySigner.name}`} /><figcaption>Bro &amp; Bro</figcaption></figure>}</div>}
        {!data.approved && <p className="po-next"><b>Next:</b> we check your details and email you when you can sign in.</p>}{wrong}</div>
        <footer className="po-foot">{data.approved && <a className="po-main" href="/login">Sign in</a>}<button type="button" className={data.approved ? "po-second" : "po-main"} onClick={download}><DownloadSimpleIcon weight="bold" />{data.approved ? "Agreement" : "Download signed agreement"}</button></footer></section>

        : <form className="po-sheet" noValidate onSubmit={next}><div className="po-body">
          {step === "terms" && <>
            <h2>In short</h2>
            <dl className="po-short"><div><dt>Where</dt><dd>{joined(data.locations)}</dd></div><div><dt>We do</dt><dd>Run the food court, the food, the staff and the app</dd></div>
              {paid ? <div><dt>You earn</dt><dd>{commissionWords(data.ratePercent, data.basis)}</dd></div> : <div><dt>You get</dt><dd>A food court for your people and sales reports. No commission is agreed.</dd></div>}
              <div><dt>You speak to</dt><dd>One team, Bro &amp; Bro, for everything</dd></div></dl>
            <div className="po-terms-head"><h2>Full agreement</h2><button type="button" className="po-link" onClick={download}><DownloadSimpleIcon weight="bold" />PDF</button></div>
            <article className="po-terms">{data.terms.split(/\n{2,}/).map((block, n) => { const [head, ...rest] = block.split("\n"); return rest.length && head.length < 80 ? <section key={n}><h3>{head}</h3><p>{rest.join("\n")}</p></section> : <p key={n}>{block}</p>; })}</article>
            {data.companySigner && <CompanySignature signer={data.companySigner} />}</>}
          {step === "company" && <><p>These go on your agreement and statements.</p><div className="po-grid">
            {field("legalName", "Registered company name", { full: true, maxLength: 200, autoComplete: "organization" })}
            {field("address", "Registered address", { full: true, maxLength: 1000, autoComplete: "street-address" })}
            {field("city", "City", { maxLength: 120 })}{field("pincode", "PIN code", { inputMode: "numeric", maxLength: 6 })}
            {field("state", "State", { full: true, maxLength: 120 })}
            {field("gstin", "GSTIN", { upper: true, full: true, maxLength: 15, hint: "Leave empty if you aren't registered." })}
            {field("pan", paid ? "PAN" : "PAN (optional)", { upper: true, full: true, maxLength: 10 })}</div></>}
          {step === "bank" && <><p>{data.bankRequired ? "We send your commission here." : <><b>This is optional.</b> We&apos;ll use it only if we ever need to pay you.</>} We never ask for a PIN, OTP or card number.</p><div className="po-grid">
            {field("accountHolder", "Name on the account", { full: true, maxLength: 160 })}
            {field("accountNumber", "Account number", { full: true, inputMode: "numeric", maxLength: 34 })}
            {field("confirmAccountNumber", "Account number again", { full: true, inputMode: "numeric", maxLength: 34 })}
            {field("bankName", "Bank", { maxLength: 160 })}{field("ifsc", "IFSC", { upper: true, maxLength: 11 })}
            <div className="po-full po-field"><label className={`po-photo ${form.cheque ? "has" : ""}`}><input id="po-cheque" type="file" accept="image/*" onChange={pickCheque} />{form.cheque ? <><img src={form.cheque} alt="Your cheque or passbook" /><span>Change photo</span></> : <><CameraIcon weight="fill" /><span>Photo of a cancelled cheque or passbook{!data.bankRequired && " (optional)"}</span></>}</label>{problem?.field === "cheque" && <span className="po-bad" role="alert">{problem.message}</span>}</div></div></>}
          {step === "accept" && <><div className="po-grid">
            {field("acceptedName", "Your full name", { maxLength: 160, autoComplete: "name" })}
            {field("acceptedTitle", "Your role", { maxLength: 120, autoComplete: "organization-title", placeholder: "Director" })}
            <div className="po-full po-field"><span className="po-label">Your signature cuts the ribbon</span><SignaturePad id="po-signature" label="Your signature" name={form.acceptedName} value={form.signature} invalid={problem?.field === "signature"} onChange={signature => set("signature", signature)} />{problem?.field === "signature" && <span className="po-bad" role="alert">{problem.message}</span>}</div>
            {!data.hasLogin && field("password", "Create a password", { full: true, type: "password", autoComplete: "new-password", maxLength: 72, hint: `At least 10 characters. You'll sign in with ${data.phone}.` })}</div>
            <label className="po-agree"><input id="po-accepted" type="checkbox" checked={form.accepted} onChange={e => set("accepted", e.target.checked)} /><span>I&apos;ve read the agreement and can sign it for <b>{form.legalName}</b>.</span></label>
            {problem?.field === "accepted" && <p role="alert" className="po-bad">{problem.message}</p>}
            <p className="po-small">We record your name, the time and your internet address with this agreement. <button type="button" className="po-link" onClick={() => go("terms")}>Read it again</button></p></>}
          {wrong}</div>
          <footer className="po-foot"><button type="button" className="po-back" aria-label="Back" disabled={busy} onClick={() => go(steps[index - 1] || "welcome")}><ArrowLeftIcon weight="bold" /></button>
            {step === "bank" && !data.bankRequired && <button type="button" className="po-second" onClick={() => { setForm(withoutBank); go(steps[index + 1]); }}>Skip for now</button>}
            <button type="submit" className="po-main" disabled={busy}>{busy ? "Sending code…" : step === "accept" ? "Sign agreement" : step === "bank" && !data.bankRequired ? "Save" : NEXT[steps[index + 1]]}</button></footer>
        </form>}

    {asking && !data.completed && <CodeDialog first={first} ending={data.phone?.slice(-2)} code={form.code} busy={busy} problem={problem?.message} onCode={value => set("code", value)} onSign={sign} onResend={sendCode} onClose={() => { setAsking(false); setProblem(null); }} />}
  </main>;
}

/** Sent to the invited person's own WhatsApp, so a colleague copied on the email can read everything but not sign. */
function CodeDialog({ first, ending, code, busy, problem, onCode, onSign, onResend, onClose }) {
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

function CompanySignature({ signer }) {
  return <figure className="po-signed"><figcaption>Already signed for Bro &amp; Bro</figcaption><img src={signer.signature} alt={`Signature of ${signer.name}`} /><b>{signer.name}</b><span>{signer.title}, {day(signer.signedAt)}</span></figure>;
}
CompanySignature.propTypes = { signer: PropTypes.object.isRequired };
