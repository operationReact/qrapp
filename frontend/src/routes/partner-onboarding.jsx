import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import axios from "axios";
import { ArrowLeftIcon, CameraIcon, DownloadSimpleIcon, XIcon } from "@phosphor-icons/react";
import { SignaturePad } from "@/components/SignaturePad";
import { Building } from "@/components/partner-onboarding/Building";
import { PartnerScene } from "@/components/partner-onboarding/PartnerScene";
import { Agreement, OurReply, ReviewSuggestions, SuggestDialog, WaitingForReply } from "@/components/partner-onboarding/Suggestions";
import { baseURL } from "@/services";
import { countOf, keep, newKey, partsOf, toSend } from "@/lib/partnerSuggestions";
import { commissionWords } from "@/lib/partnerAdmin";
import { checkStep, chequePhoto, draftOf, EMPTY_ACCEPTANCE, joined, onboardingError, stepsFor, themeOf } from "@/lib/partnerOnboarding";
import "@/styles/partner-onboarding.css";
import "@/styles/signature-pad.css";

export const Route = createFileRoute("/partner-onboarding")({ component: PartnerOnboarding });
// Its own client: this page works without signing in and must never send someone else's session.
const client = axios.create({ baseURL, timeout: 30000 }), prefix = "/api/public/partner-onboarding/";
const HEADINGS = { terms: "The agreement", review: "Your suggestions", waiting: "We’ve got your suggestions", company: "Your company", bank: "Bank details", accept: "Sign the agreement" };
const NEXT = { company: "Next: company", bank: "Next: bank", accept: "Next: sign" };
const day = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));
const draftKey = data => `partner-onboarding-${data.offerHash?.slice(0, 16)}`;
const savedDraft = data => { try { return JSON.parse(localStorage.getItem(draftKey(data))) || {}; } catch { return {}; } };
/** Suggestions not sent yet, kept on this phone for this exact wording. */
const asksKey = data => `partner-suggestions-${data.offerHash?.slice(0, 16)}`;
const savedAsks = data => { try { const saved = JSON.parse(localStorage.getItem(asksKey(data))); return Array.isArray(saved) ? saved : []; } catch { return []; } };

function PartnerOnboarding() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") || "");
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  const [data, setData] = useState(null), [failure, setFailure] = useState(valid ? "" : "This link isn't complete. Open it again from the email."), [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState(EMPTY_ACCEPTANCE), [step, setStep] = useState("welcome"), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false), [justSigned, setJustSigned] = useState(false);
  const [items, setItems] = useState([]), [writing, setWriting] = useState(null);
  const heading = useRef(null), moved = useRef(false);

  useEffect(() => {
    if (!valid) return undefined;
    let live = true;
    client.post(`${prefix}open`, { token }).then(({ data: found }) => {
      if (!live) return;
      // Kept in memory only, so the link isn't left in the address bar or history.
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setData(found);
      // Back for our reply: straight to it.
      if (found.suggestions?.length && !found.waiting) setStep("terms");
      if (!found.completed && !found.waiting) setItems(savedAsks(found));
      if (!found.completed) setForm(current => ({ ...current, ...Object.fromEntries(Object.entries(found.details).filter(([, value]) => value)), ...savedDraft(found), acceptedName: found.contactName || "" }));
    }).catch(error => { if (live) setFailure(onboardingError(error, "This page couldn't be loaded. Check your internet and try again.")); });
    return () => { live = false; };
  }, [token, valid, attempt]);
  useEffect(() => { if (moved.current) { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step, justSigned, data?.waiting]);

  const steps = data && !data.completed ? stepsFor(data) : [], index = step === "review" ? 0 : steps.indexOf(step), paid = data?.ratePercent != null;
  const asks = next => { setItems(next); if (!next.length && step === "review") go("terms"); try { if (next.length) localStorage.setItem(asksKey(data), JSON.stringify(next)); else localStorage.removeItem(asksKey(data)); } catch { /* Only a convenience. */ } };
  const parts = data?.terms ? partsOf(data.terms) : [], replied = data?.waiting ? [] : data?.suggestions || [];
  const writeNew = entry => setWriting({ key: entry?.key || newKey(items), part: null, entry });
  const writeOn = part => setWriting({ key: String(part.index), part, entry: items.find(entry => entry.key === String(part.index)) });
  async function sendAsks() {
    setBusy(true); setProblem(null);
    try { const { data: found } = await client.post(`${prefix}suggest`, { token, offerHash: data.offerHash, items: toSend(items) }); asks([]); moved.current = true; setData(found); }
    catch (error) { setProblem({ message: onboardingError(error, "Your suggestions weren't sent. Try again.") }); } finally { setBusy(false); }
  }
  async function takeBack() {
    setBusy(true); setProblem(null);
    try { const { data: found } = await client.post(`${prefix}withdraw`, { token }); setData(found); go("terms"); }
    catch (error) { setProblem({ message: onboardingError(error, "That didn't work. Try again.") }); } finally { setBusy(false); }
  }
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
    if (step === "review") { await sendAsks(); return; }
    if (step === "terms" && items.length) { go("review"); return; }
    const found = checkStep(step, form, data);
    if (found) { setProblem(found); document.getElementById(`po-${found.field}`)?.focus(); return; }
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
  const view = data.completed ? "done" : data.waiting ? "waiting" : step, big = view === "welcome" || view === "done", film = view === "welcome" ? "invite" : view === "done" ? (data.approved ? "open" : "soon") : undefined;
  const label = `The Bro & Bro building and the ${data.partnerName} building, joined by a food court${film === "soon" ? " that opens soon" : film === "open" ? " that is now open" : ""}`;
  const wrong = problem && !problem.field && <p role="alert" className="po-bad">{problem.message}</p>;

  return <main className={`po ${big ? "is-big" : ""} is-${view}`}><meta name="referrer" content="no-referrer" />
    <section className="po-stage">
      <header className="po-top"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" />{view === "welcome" && data.contactName && <span>For {data.contactName}</span>}</header>
      <div className="po-title">
        {!big && view !== "waiting" && <><div className="po-dots" aria-hidden="true">{steps.map((key, n) => <i key={key} className={`${n <= index ? "on" : ""} ${n === index ? "now" : ""}`} />)}</div><p>Step {index + 1} of {steps.length}</p></>}
        <h1 ref={heading} tabIndex={-1}>{view === "welcome" ? `Welcome, ${data.partnerName}. We’re so glad you’re here.` : view === "done" ? (data.approved ? "Your food court is open." : `We’re partners${name}.`) : HEADINGS[view]}</h1>
      </div>
      <PartnerScene film={film} scene={film ? undefined : ["review", "waiting"].includes(view) ? "terms" : step} theme={themeOf(data)} label={label} />
    </section>

    {view === "welcome" ? <section className="po-sheet"><div className="po-body">
      <p className="po-lead">Together, we&apos;ll bring your people a food court at <b>{joined(data.locations)}</b>. You give the space. We take care of everything else.</p>
      {paid ? <div className="po-offer"><strong>{Number(data.ratePercent)}%</strong><span>is what you earn, {commissionWords(data.ratePercent, data.basis).replace(/^\S+ /, "")}.</span></div>
        : <div className="po-offer is-free"><b>What your people get</b><span>Fresh food, ordered and paid by phone, and one team to talk to for everything.</span></div>}
      <ol className="po-plan"><li><b>Read the agreement</b><span>{data.companySigner ? "Already signed by us" : "Plain English"}</span></li><li><b>{data.bankRequired ? "Add your company and bank" : "Check your company"}</b><span>{data.bankRequired ? "Two short pages" : "One short page"}</span></li><li><b>Sign</b><span>With a WhatsApp code</span></li></ol></div>
      <footer className="po-foot"><button type="button" className="po-main" onClick={() => go("terms")}>Let&apos;s begin</button></footer></section>

      : view === "done" ? <section className="po-sheet"><div className="po-body">
        <p className="po-lead">{data.approved ? <>Your login is in your email. Sign in with <b>{data.phone}</b> to see how it&apos;s doing.</> : <>Signed by both sides. A copy is on its way to your email.</>}</p>
        {data.mine && <div className="po-pair"><figure><img src={data.mine.picture} alt={`Signature of ${data.mine.name}`} /><figcaption>{data.partnerName}</figcaption></figure>{data.companySigner && <figure><img src={data.companySigner.signature} alt={`Signature of ${data.companySigner.name}`} /><figcaption>Bro &amp; Bro</figcaption></figure>}</div>}
        {!data.approved && <div className="po-offer is-free"><b>Login details coming soon</b><span>We&apos;re getting your food court ready. We&apos;ll email your login details once it&apos;s open.</span></div>}{wrong}</div>
        <footer className="po-foot">{data.approved && <a className="po-main" href="/login?portal=partner">Sign in</a>}<button type="button" className={data.approved ? "po-second" : "po-main"} onClick={download}><DownloadSimpleIcon weight="bold" />{data.approved ? "Agreement" : "Download signed agreement"}</button></footer></section>

      : view === "waiting" ? <section className="po-sheet"><div className="po-body"><WaitingForReply first={first} email={data.email} suggestions={data.suggestions} />{wrong}</div>
        <footer className="po-foot"><button type="button" className="po-second" disabled={busy} onClick={takeBack}>{busy ? "One moment…" : "Sign it as it is instead"}</button></footer></section>

        : <form className="po-sheet" noValidate onSubmit={next}><div className="po-body">
          {step === "review" && <ReviewSuggestions items={items} parts={parts} onEdit={entry => entry.part == null ? writeNew(entry) : writeOn(parts[entry.part])} onRemove={key => asks(items.filter(entry => entry.key !== key))} />}
          {step === "terms" && <>
            {replied.length > 0 ? <OurReply suggestions={replied} /> : <div><h2>In short</h2>
            <dl className="po-short"><div><dt>Where</dt><dd>{joined(data.locations)}</dd></div><div><dt>We do</dt><dd>Run the food court, the food, the staff and the app</dd></div>
              {paid ? <div><dt>You earn</dt><dd>{commissionWords(data.ratePercent, data.basis)}</dd></div> : <div><dt>You get</dt><dd>A food court for your people, and one team for everything</dd></div>}
              <div><dt>You speak to</dt><dd>One team, Bro &amp; Bro, for everything</dd></div></dl></div>}
            <div className="po-terms-head"><h2>Full agreement</h2><button type="button" className="po-link" onClick={download}><DownloadSimpleIcon weight="bold" />PDF</button></div>
            {!replied.length && <p className="po-tip"><b>Want something different?</b> Tap Suggest next to that part. Nothing is final until you sign.</p>}
            <Agreement parts={parts} items={items} changed={replied.filter(entry => entry.status === "AGREED").map(entry => entry.newText)} onOpen={writeOn} onAdd={writeNew} onRemove={key => asks(items.filter(entry => entry.key !== key))} />
            {data.companySigner && <CompanySignature signer={data.companySigner} />}</>}
          {step === "company" && <><p>These go on your agreement{paid && " and statements"}.</p><div className="po-grid">
            {field("legalName", "Registered company name", { full: true, maxLength: 200, autoComplete: "organization" })}
            {field("address", "Registered address", { full: true, maxLength: 1000, autoComplete: "street-address" })}
            {field("city", "City", { maxLength: 120 })}{field("pincode", "PIN code", { inputMode: "numeric", maxLength: 6 })}
            {field("state", "State", { full: true, maxLength: 120 })}
            {field("gstin", "GSTIN", { upper: true, full: true, maxLength: 15, hint: "Leave empty if you aren't registered." })}
            {field("pan", paid ? "PAN" : "PAN (optional)", { upper: true, full: true, maxLength: 10 })}</div></>}
          {step === "bank" && <><p>We send your commission here. We never ask for a PIN, OTP or card number.</p><div className="po-grid">
            {field("accountHolder", "Name on the account", { full: true, maxLength: 160 })}
            {field("accountNumber", "Account number", { full: true, inputMode: "numeric", maxLength: 34 })}
            {field("confirmAccountNumber", "Account number again", { full: true, inputMode: "numeric", maxLength: 34 })}
            {field("bankName", "Bank", { maxLength: 160 })}{field("ifsc", "IFSC", { upper: true, maxLength: 11 })}
            <div className="po-full po-field"><label className={`po-photo ${form.cheque ? "has" : ""}`}><input id="po-cheque" type="file" accept="image/*" onChange={pickCheque} />{form.cheque ? <><img src={form.cheque} alt="Your cheque or passbook" /><span>Change photo</span></> : <><CameraIcon weight="fill" /><span>Photo of a cancelled cheque or passbook</span></>}</label>{problem?.field === "cheque" && <span className="po-bad" role="alert">{problem.message}</span>}</div></div></>}
          {step === "accept" && <><div className="po-grid">
            {field("acceptedName", "Your full name", { maxLength: 160, autoComplete: "name" })}
            {field("acceptedTitle", "Your role", { maxLength: 120, autoComplete: "organization-title", placeholder: "Director" })}
            <div className="po-full po-field"><span className="po-label">Your signature cuts the ribbon</span><SignaturePad id="po-signature" label="Your signature" name={form.acceptedName} value={form.signature} invalid={problem?.field === "signature"} onChange={signature => set("signature", signature)} />{problem?.field === "signature" && <span className="po-bad" role="alert">{problem.message}</span>}</div></div>
            <label className="po-agree"><input id="po-accepted" type="checkbox" checked={form.accepted} onChange={e => set("accepted", e.target.checked)} /><span>I&apos;ve read the agreement and can sign it for <b>{form.legalName}</b>.</span></label>
            {problem?.field === "accepted" && <p role="alert" className="po-bad">{problem.message}</p>}
            <p className="po-small">We record your name, the time and your internet address with this agreement. <button type="button" className="po-link" onClick={() => go("terms")}>Read it again</button></p></>}
          {wrong}</div>
          <footer className="po-foot"><button type="button" className="po-back" aria-label="Back" disabled={busy} onClick={() => go(step === "review" ? "terms" : steps[index - 1] || "welcome")}><ArrowLeftIcon weight="bold" /></button>
            <button type="submit" className="po-main" disabled={busy}>{busy ? step === "review" ? "Sending…" : "Sending code…" : step === "review" ? `Send ${countOf(items.length)}` : step === "terms" && items.length ? `Check ${countOf(items.length)}` : step === "accept" ? "Sign agreement" : NEXT[steps[index + 1]]}</button></footer>
        </form>}

    {writing && <SuggestDialog key={writing.key} part={writing.part} entry={writing.entry} onClose={() => setWriting(null)} onSave={(want, why) => { asks(keep(items, { key: writing.key, part: writing.part?.index ?? null, want, why })); setWriting(null); }} />}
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
