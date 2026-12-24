import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import axios from "axios";
import { CheckCircleIcon, DownloadSimpleIcon, MapPinIcon } from "@phosphor-icons/react";
import { SignaturePad } from "@/components/SignaturePad";
import { baseURL } from "@/services";
import { commissionWords } from "@/lib/partnerAdmin";
import { checkStep, EMPTY_ACCEPTANCE, onboardingError } from "@/lib/partnerOnboarding";
import "@/styles/partner-onboarding.css";
import "@/styles/signature-pad.css";

export const Route = createFileRoute("/partner-onboarding")({ component: PartnerOnboarding });
// Its own client: this page works without signing in and must never send someone else's session.
const client = axios.create({ baseURL, timeout: 30000 }), prefix = "/api/public/partner-onboarding/";
const TITLES = { terms: "Agreement", company: "Company", bank: "Bank", accept: "Sign" };
const day = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));

function PartnerOnboarding() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") || "");
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  const [data, setData] = useState(null), [failure, setFailure] = useState(valid ? "" : "This link isn't complete. Open it again from the email."), [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState(EMPTY_ACCEPTANCE), [step, setStep] = useState("terms"), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false);
  const heading = useRef(null), moved = useRef(false);

  useEffect(() => {
    if (!valid) return undefined;
    let live = true;
    client.post(`${prefix}open`, { token }).then(({ data: found }) => {
      if (!live) return;
      // Kept in memory only, so the link isn't left in the address bar or history.
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setData(found);
      if (!found.completed) setForm(current => ({ ...current, ...Object.fromEntries(Object.entries(found.details).filter(([, value]) => value)), acceptedName: found.contactName || "" }));
    }).catch(error => { if (live) setFailure(onboardingError(error, "This page couldn't be loaded. Check your internet and try again.")); });
    return () => { live = false; };
  }, [token, valid, attempt]);
  useEffect(() => { if (moved.current) { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step]);

  const go = next => { moved.current = true; setProblem(null); setStep(next); };
  const steps = data ? ["terms", "company", ...(data.bankRequired ? ["bank"] : []), "accept"] : [], index = steps.indexOf(step);
  const set = (key, value) => { setProblem(null); setForm(current => ({ ...current, [key]: value })); };
  const field = (name, label, { full, hint, upper, ...input } = {}) => { const bad = problem?.field === name; return <label className={`po-field ${full ? "po-full" : ""}`}>{label}<input id={`po-${name}`} type="text" autoComplete="off" aria-invalid={bad || undefined} value={form[name]} onChange={e => set(name, upper ? e.target.value.toUpperCase() : e.target.value)} {...input} />{bad ? <span className="po-bad" role="alert">{problem.message}</span> : hint && <span>{hint}</span>}</label>; };
  async function download() {
    try {
      const file = (await client.post(`${prefix}document`, { token }, { responseType: "blob" })).data, url = URL.createObjectURL(file), a = document.createElement("a");
      a.href = url; a.download = data.completed ? "Bro and Bro partner agreement.pdf" : "Bro and Bro partner agreement for review.pdf"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { setProblem({ message: "The PDF couldn't be downloaded. Try again." }); }
  }
  async function next(e) {
    e.preventDefault();
    if (busy) return;
    const found = checkStep(step, form, data);
    if (found) { setProblem(found); requestAnimationFrame(() => document.getElementById(`po-${found.field}`)?.focus()); return; }
    if (step !== "accept") { go(steps[index + 1]); return; }
    setBusy(true); setProblem(null);
    try {
      await client.post(`${prefix}accept`, { ...form, token, offerHash: data.offerHash });
      setForm(EMPTY_ACCEPTANCE); moved.current = true;
      setData(current => ({ ...current, completed: true })); window.scrollTo(0, 0);
    } catch (error) { setProblem({ message: onboardingError(error, "This wasn't sent. Try again.") }); } finally { setBusy(false); }
  }

  return <main className="po"><meta name="referrer" content="no-referrer" />
    <header className="po-top"><img src="/bro-logo.png" alt="Bro & Bro" />{data && !data.completed && <span>Step {index + 1} of {steps.length}</span>}</header>
    {failure ? <section className="po-card po-center"><h1>We couldn&apos;t open this</h1><p>{failure}</p>{valid && <button type="button" className="po-second" onClick={() => { setFailure(""); setAttempt(n => n + 1); }}>Try again</button>}<p>Need help? Email <a href="mailto:admin@broandbro.in">admin@broandbro.in</a></p></section>
      : !data ? <section className="po-card po-center" role="status"><p>Opening your invitation…</p></section>
        : data.completed ? <section className="po-card po-center"><CheckCircleIcon weight="fill" className="po-done" /><h1>Welcome, {data.partnerName}</h1><p>The agreement is signed by both sides. Sign in with <b>{data.phone}</b> and your password to see your locations and reports.</p>
          <a className="po-main" href="/login">Sign in</a><button type="button" className="po-second" onClick={download}><DownloadSimpleIcon weight="bold" />Download signed agreement</button>{problem && <p role="alert" className="po-bad">{problem.message}</p>}<p className="po-small">We&apos;ll email you a copy too. The download works from this link for 7 days.</p></section>
          : <form className="po-card" noValidate onSubmit={next}>
            <div className="po-bar" aria-hidden="true">{steps.map((key, n) => <i key={key} className={n <= index ? "on" : ""} />)}</div>
            <h1 ref={heading} tabIndex={-1}>{{ terms: `Welcome, ${data.partnerName}`, company: "Your company", bank: "Where we pay you", accept: "Sign the agreement" }[step]}</h1>
            {step === "terms" && <>
              <p>Here&apos;s what we&apos;re offering. Please read the agreement before you continue.</p>
              <dl className="po-offer"><div><dt>{data.locations.length === 1 ? "Location" : "Locations"}</dt><dd>{data.locations.map(name => <span key={name}><MapPinIcon weight="fill" />{name}</span>)}</dd></div>
                <div><dt>You earn</dt><dd>{data.ratePercent == null ? "No commission" : <><strong>{Number(data.ratePercent)}%</strong> {commissionWords(data.ratePercent, data.basis).replace(/^\S+ /, "")}</>}</dd></div></dl>
              <div className="po-terms-head"><h2>Terms and conditions</h2><button type="button" className="po-link" onClick={download}><DownloadSimpleIcon weight="bold" />PDF</button></div>
              <article className="po-terms">{data.terms.split(/\n{2,}/).map((block, n) => { const [first, ...rest] = block.split("\n"); return rest.length && first.length < 80 ? <section key={n}><h3>{first}</h3><p>{rest.join("\n")}</p></section> : <p key={n}>{block}</p>; })}</article>
              {data.companySigner && <CompanySignature signer={data.companySigner} />}</>}
            {step === "company" && <><p>These go on your agreement and statements.</p><div className="po-grid">
              {field("legalName", "Registered company name", { full: true, maxLength: 200, autoComplete: "organization" })}
              {field("address", "Registered address", { full: true, maxLength: 1000, autoComplete: "street-address" })}
              {field("city", "City", { maxLength: 120 })}{field("pincode", "PIN code", { inputMode: "numeric", maxLength: 6 })}
              {field("state", "State", { full: true, maxLength: 120 })}
              {field("gstin", "GSTIN", { full: true, upper: true, maxLength: 15, hint: "Leave empty if you aren't registered." })}
              {field("pan", "PAN", { full: true, upper: true, maxLength: 10, hint: "Optional" })}</div></>}
            {step === "bank" && <><p>We send your commission here. We&apos;ll never ask for a PIN, OTP or card number.</p><div className="po-grid">
              {field("accountHolder", "Name on the account", { full: true, maxLength: 160 })}
              {field("accountNumber", "Account number", { full: true, inputMode: "numeric", maxLength: 34 })}
              {field("confirmAccountNumber", "Account number again", { full: true, inputMode: "numeric", maxLength: 34 })}
              {field("bankName", "Bank", { maxLength: 160 })}{field("ifsc", "IFSC", { upper: true, maxLength: 11 })}</div></>}
            {step === "accept" && <><div className="po-grid">
              {field("acceptedName", "Your full name", { full: true, maxLength: 160, autoComplete: "name" })}
              {field("acceptedTitle", "Your role in the company", { full: true, maxLength: 120, autoComplete: "organization-title", placeholder: "Director" })}
              <div className="po-full po-field"><span className="po-label">Your signature</span><SignaturePad id="po-signature" label="Your signature" name={form.acceptedName} value={form.signature} invalid={problem?.field === "signature"} onChange={signature => set("signature", signature)} />{problem?.field === "signature" && <span className="po-bad" role="alert">{problem.message}</span>}</div>
              {!data.hasLogin && field("password", "Create a password", { full: true, type: "password", autoComplete: "new-password", maxLength: 72, hint: `At least 10 characters. You'll sign in with ${data.phone}.` })}</div>
              <label className="po-agree"><input id="po-accepted" type="checkbox" checked={form.accepted} onChange={e => set("accepted", e.target.checked)} /><span>I&apos;ve read the agreement and can sign it for <b>{form.legalName}</b>.</span></label>
              {problem?.field === "accepted" && <p role="alert" className="po-bad">{problem.message}</p>}
              <p className="po-small">We record your name, the time and your internet address with this agreement. <button type="button" className="po-link" onClick={() => go("terms")}>Read the agreement again</button></p></>}
            {problem && !problem.field && <p role="alert" className="po-bad">{problem.message}</p>}
            <footer>{index > 0 && <button type="button" className="po-second" disabled={busy} onClick={() => go(steps[index - 1])}>Back</button>}<button type="submit" className="po-main" disabled={busy}>{busy ? "Sending…" : step === "accept" ? "Sign agreement" : `Next: ${TITLES[steps[index + 1]].toLowerCase()}`}</button></footer>
          </form>}
  </main>;
}

function CompanySignature({ signer }) {
  return <figure className="po-signed"><figcaption>Already signed for Bro &amp; Bro</figcaption><img src={signer.signature} alt={`Signature of ${signer.name}`} /><b>{signer.name}</b><span>{signer.title}, {day(signer.signedAt)}</span></figure>;
}
CompanySignature.propTypes = { signer: PropTypes.object.isRequired };
