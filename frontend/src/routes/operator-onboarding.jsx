import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { ArrowLeftIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { AgreementPaper } from "@/components/agreement/AgreementPaper";
import { SignaturePad } from "@/components/SignaturePad";
import { Building } from "@/components/partner-onboarding/Building";
import { CodeDialog, CompanySignature } from "@/components/partner-onboarding/CodeDialog";
import { hasExtras, PayExample, PayRules } from "@/components/operator-onboarding/PayExample";
import { SetPassword } from "@/components/operator-onboarding/SetPassword";
import { baseURL } from "@/services";
import { BUSINESS_TYPES, checkStep, draftOf, EMPTY_SIGNING, operatorError, PAID, STEPS } from "@/lib/operatorOnboarding";
import "@/styles/partner-onboarding.css";
import "@/styles/operator-journey.css";
import "@/styles/signature-pad.css";

export const Route = createFileRoute("/operator-onboarding")({ component: OperatorOnboarding });
// Its own client: this page works without signing in and must never send someone else's session.
const client = axios.create({ baseURL, timeout: 30000 }), prefix = "/api/public/operator-onboarding/";
const HEADINGS = { pay: "How you’re paid", terms: "The agreement", business: "Your business", bank: "Your bank account", accept: "Sign the agreement" };
const NEXT = { terms: "Next: agreement", business: "Next: business", bank: "Next: bank", accept: "Next: sign" };
/** The food court fills up as they go: lights, tables, counters, then staff and a ribbon that their signature cuts. */
const STAGE = { welcome: 0, pay: 1, terms: 2, business: 3, bank: 3, accept: 4 };
const draftKey = data => `operator-onboarding-${data.offerHash?.slice(0, 16)}`;
const savedDraft = data => { try { return JSON.parse(localStorage.getItem(draftKey(data))) || {}; } catch { return {}; } };

function OperatorOnboarding() {
  const [link] = useState(() => { const hash = new URLSearchParams(window.location.hash.slice(1)); return { token: hash.get("token") || "", activate: hash.get("mode") === "activate" }; });
  const { token } = link, valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  const [data, setData] = useState(null), [failure, setFailure] = useState(valid ? "" : "This link isn't complete. Open it again from the email."), [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState(EMPTY_SIGNING), [step, setStep] = useState("welcome"), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false), [asking, setAsking] = useState(false), [mine, setMine] = useState(null);
  const heading = useRef(null), moved = useRef(false);
  const post = (path, body, options) => client.post(prefix + path, { token, ...body }, options);

  // A second link opened in this tab only changes the part after #, which doesn't load the page again by itself.
  useEffect(() => { const fresh = () => { if (window.location.hash) window.location.reload(); }; window.addEventListener("hashchange", fresh); return () => window.removeEventListener("hashchange", fresh); }, []);
  useEffect(() => {
    if (!valid) return undefined;
    let live = true;
    client.post(prefix + (link.activate ? "activation" : "open"), { token }).then(({ data: found }) => {
      if (!live) return;
      // Kept in memory only, so the link isn't left in the address bar or history.
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setData(found);
      if (found.details) setForm(current => ({ ...current, ...Object.fromEntries(Object.entries(found.details).filter(([, value]) => value)), ...savedDraft(found), acceptedName: found.contactName || "" }));
      if (found.reviewNote && !found.signed) setStep("business");
    }).catch(error => { if (live) setFailure(operatorError(error, "This page couldn't be loaded. Check your internet and try again.")); });
    return () => { live = false; };
  }, [token, valid, link.activate, attempt]);
  useEffect(() => { if (moved.current) { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step, data?.signed]);

  const go = next => { moved.current = true; setProblem(null); setStep(next); }, index = STEPS.indexOf(step);
  const set = (key, value) => { setProblem(null); setForm(current => ({ ...current, [key]: value })); };
  const field = (name, label, { full, hint, upper, area, ...input } = {}) => { const bad = problem?.field === name, Tag = area ? "textarea" : "input"; return <label className={`po-field ${full ? "po-full" : ""}`}>{label}<Tag id={`po-${name}`} type={area ? undefined : "text"} autoComplete="off" aria-invalid={bad || undefined} value={form[name]} onChange={event => set(name, upper ? event.target.value.toUpperCase() : event.target.value)} {...input} />{bad ? <span className="po-bad" role="alert">{problem.message}</span> : hint && <span>{hint}</span>}</label>; };
  async function download() {
    try {
      const { data: file } = await post("document", {}, { responseType: "blob" }), url = URL.createObjectURL(file), a = document.createElement("a");
      a.href = url; a.download = data.signed ? "Bro and Bro operator agreement.pdf" : "Bro and Bro operator agreement for review.pdf"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { setProblem({ message: "The PDF couldn't be downloaded. Try again." }); }
  }
  async function sendCode() {
    setBusy(true); setProblem(null);
    try { await post("code"); setAsking(true); } catch (error) {
      // A code that went out a moment ago still works, so let them type it.
      const recent = error?.response?.data?.message === "resend_cooldown";
      if (recent) setAsking(true);
      setProblem({ field: asking || recent ? "code" : undefined, message: operatorError(error, "The code wasn't sent. Try again.") });
    } finally { setBusy(false); }
  }
  async function next(event) {
    event.preventDefault();
    if (busy) return;
    const found = checkStep(step, form, data);
    if (found) { setProblem(found); document.getElementById(`po-${found.field}`)?.focus(); return; }
    if (step === "business") try { localStorage.setItem(draftKey(data), JSON.stringify(draftOf(form))); } catch { /* Only a convenience. */ }
    if (step === "accept") await sendCode(); else go(STEPS[index + 1]);
  }
  async function sign() {
    if (busy) return;
    if (!/^\d{6}$/.test(form.code)) { setProblem({ field: "code", message: "Enter the 6 digits from WhatsApp." }); return; }
    setBusy(true); setProblem(null);
    try {
      await post("sign", { ...form, offerHash: data.offerHash }, { timeout: 60000 });
      try { localStorage.removeItem(draftKey(data)); } catch { /* Nothing was kept. */ }
      setMine({ name: form.acceptedName, business: form.legalName, picture: form.signature }); setForm(EMPTY_SIGNING); setAsking(false); moved.current = true;
      setData(current => ({ ...current, signed: true }));
    } catch (error) { set("code", ""); setProblem({ field: "code", message: operatorError(error, "This wasn't sent. Try again.") }); } finally { setBusy(false); }
  }

  if (failure || !data) return <main className="po po-plain oj"><meta name="referrer" content="no-referrer" /><section className="po-stage"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" /><Building stage={0} /></section>
    <section className="po-sheet" role={failure ? undefined : "status"}>{failure ? <div className="po-body"><h1>We couldn&apos;t open this</h1><p>{failure}</p><p>Need help? Email <a href="mailto:admin@broandbro.in">admin@broandbro.in</a></p>{valid && <button type="button" className="po-main" onClick={() => { setFailure(""); setAttempt(n => n + 1); }}>Try again</button>}</div> : <div className="po-body"><p>Opening your invitation…</p></div>}</section></main>;
  if (link.activate) return <SetPassword data={data} post={post} />;

  const first = (data.contactName || "").trim().split(/\s+/)[0], name = first ? `, ${first}` : "", view = data.signed ? "done" : step, big = view === "welcome" || view === "done";
  const wrong = problem && !problem.field && <p role="alert" className="po-bad">{problem.message}</p>;

  return <main className={`po oj ${big ? "is-big" : ""} is-${view}`}><meta name="referrer" content="no-referrer" />
    <section className="po-stage">
      <header className="po-top"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" />{view === "welcome" && <span>For {data.contactName}</span>}</header>
      <div className="po-title">
        {!big && <><div className="po-dots" aria-hidden="true">{STEPS.map((key, n) => <i key={key} className={`${n <= index ? "on" : ""} ${n === index ? "now" : ""}`} />)}</div><p>Step {index + 1} of {STEPS.length}</p></>}
        <h1 ref={heading} tabIndex={-1}>{view === "welcome" ? `Welcome${name}. Let’s run this food court together.` : view === "done" ? `It’s signed${name}.` : HEADINGS[view]}</h1>
      </div>
      <Building stage={view === "done" ? 5 : STAGE[view]} label={`The food court at ${data.locationName}`} />
    </section>

    {view === "welcome" ? <section className="po-sheet"><div className="po-body">
      <p className="po-lead">You make and serve the food at <b>{data.locationName}</b>. We bring the app, look after payments and pay you.</p>
      <div className="po-offer"><strong>₹40</strong><span>is what we aim to credit you for an item that costs you ₹20 to make, when you expect 100% profit.</span></div>
      <ol className="po-plan"><li><b>See how you&apos;re paid</b><span>Try your own dishes</span></li><li><b>Read the agreement</b><span>Already signed by us</span></li><li><b>Add your business and bank</b><span>Two short pages</span></li><li><b>Sign</b><span>With a WhatsApp code</span></li></ol></div>
      <footer className="po-foot"><button type="button" className="po-main" onClick={() => go("pay")}>See how you&apos;re paid</button></footer></section>

      : view === "done" ? <section className="po-sheet"><div className="po-body">
        <p className="po-lead">Signed by both sides. {mine ? "A copy is on its way to your email." : "You can download your copy here."}</p>
        {mine && <div className="po-pair"><figure><img src={mine.picture} alt={`Signature of ${mine.name}`} /><figcaption>{mine.business}</figcaption></figure>{data.companySigner && <figure><img src={data.companySigner.signature} alt={`Signature of ${data.companySigner.name}`} /><figcaption>Bro &amp; Bro</figcaption></figure>}</div>}
        <ol className="oj-next"><li><b>We check your details</b><span>Your business papers and bank account</span></li><li><b>You set your password</b><span>We&apos;ll email a link to {data.email}</span></li><li><b>You tell us your menu</b><span>For each item, its making cost and the profit you expect</span></li></ol>{wrong}</div>
        <footer className="po-foot"><button type="button" className="po-main" onClick={download}><DownloadSimpleIcon weight="bold" />Download agreement</button></footer></section>

        : <form className="po-sheet" noValidate onSubmit={next}><div className="po-body">
          {data.reviewNote && ["business", "bank"].includes(step) && <div className="oj-note" role="note"><b>Please correct this</b><p>{data.reviewNote}</p></div>}
          {step === "pay" && <><PayExample /><PayRules terms={data.terms} /></>}
          {step === "terms" && <><div><h2>Summary</h2>
            <dl className="po-short"><div><dt>Food court</dt><dd>{data.locationName}</dd></div><div><dt>Operator</dt><dd>Procures, prepares and serves the food</dd></div>{/^\d+\. Service, Staff Conduct and Brand Standards$/m.test(data.terms) && <div><dt>Standards</dt><dd>Respectful service, proper dress with head caps, strict hygiene and Bro &amp; Bro branding, at all times</dd></div>}<div><dt>Bro &amp; Bro decides</dt><dd>The menu and the selling prices</dd></div><div><dt>Payout</dt><dd>{hasExtras(data.terms) ? "Approved making cost plus approved profit, for each item sold" : "Making cost plus the profit you expect. We aim for this on every item"}</dd></div>{hasExtras(data.terms) && <div className="is-extra"><dt>Extra income</dt><dd>A share of the profit on Bro &amp; Bro products, and accepted party orders</dd></div>}{/offers and milestone rewards/i.test(data.terms) && <div><dt>Promotions</dt><dd>Funded in full by Bro &amp; Bro. The payout stays the same</dd></div>}<div><dt>Payment</dt><dd>To the operator&apos;s bank account, {PAID[data.settlementCycle] || PAID.WEEKLY}</dd></div></dl></div>
            <div className="po-terms-head"><h2>Full agreement</h2><button type="button" className="po-link" onClick={download}><DownloadSimpleIcon weight="bold" />PDF</button></div>
            <AgreementPaper title="Food court operator agreement" between={`Between Bro & Bro Hospitality LLP and ${data.businessName || "you"}, for ${data.locationName}`} status="Already signed by Bro & Bro" body={data.terms} />
            <CompanySignature signer={data.companySigner} /></>}
          {step === "business" && <><p>These go on your agreement.</p><div className="po-grid">
            {field("legalName", "Registered business name", { full: true, maxLength: 200, autoComplete: "organization" })}
            {field("tradeName", "Name customers know (optional)", { full: true, maxLength: 200 })}
            <div className="po-full po-field" role="radiogroup" aria-label="Business type"><span className="po-label">Business type</span><div className="oj-types">{Object.entries(BUSINESS_TYPES).map(([key, label], n) => <label key={key}><input id={n ? undefined : "po-businessType"} type="radio" name="businessType" checked={form.businessType === key} onChange={() => set("businessType", key)} />{label}</label>)}</div>{problem?.field === "businessType" && <span className="po-bad" role="alert">{problem.message}</span>}</div>
            {field("businessAddress", "Registered address", { full: true, area: true, rows: 2, maxLength: 1000, autoComplete: "street-address" })}
            {field("fssai", "FSSAI number", { full: true, inputMode: "numeric", maxLength: 14, hint: "Leave empty if you don't have it yet. You need one before you open." })}
            {field("gstin", "GSTIN", { upper: true, full: true, maxLength: 15, hint: "Leave empty if you aren't registered." })}</div></>}
          {step === "bank" && <><p>{data.bankEnding ? <>We have your account ending <b>{data.bankEnding}</b>. Leave this page empty to keep it.</> : "We send your money here. We never ask for a PIN, OTP or card number."}</p><div className="po-grid">
            {field("accountHolder", "Name on the account", { full: true, maxLength: 160 })}
            {field("accountNumber", "Account number", { full: true, inputMode: "numeric", maxLength: 34 })}
            {field("confirmAccountNumber", "Account number again", { full: true, inputMode: "numeric", maxLength: 34 })}
            {field("bankName", "Bank", { maxLength: 160 })}{field("ifsc", "IFSC", { upper: true, maxLength: 11 })}</div></>}
          {step === "accept" && <><div className="po-grid">
            {field("acceptedName", "Your full name", { maxLength: 160, autoComplete: "name" })}
            {field("acceptedTitle", "Your role", { maxLength: 120, autoComplete: "organization-title", placeholder: "Owner" })}
            <div className="po-full po-field"><span className="po-label">Your signature cuts the ribbon</span><SignaturePad id="po-signature" label="Your signature" name={form.acceptedName} value={form.signature} invalid={problem?.field === "signature"} onChange={signature => set("signature", signature)} />{problem?.field === "signature" && <span className="po-bad" role="alert">{problem.message}</span>}</div></div>
            <label className="po-agree"><input id="po-accepted" type="checkbox" checked={form.accepted} onChange={event => set("accepted", event.target.checked)} /><span>I&apos;ve read the agreement, my details are correct, and I can sign for <b>{form.legalName}</b>. I agree that Bro &amp; Bro decides the menu and the selling prices.</span></label>
            {problem?.field === "accepted" && <p role="alert" className="po-bad">{problem.message}</p>}
            <p className="po-small">We record your name, the time and your internet address with this agreement. <button type="button" className="po-link" onClick={() => go("terms")}>Read it again</button></p></>}
          {wrong}</div>
          <footer className="po-foot"><button type="button" className="po-back" aria-label="Back" disabled={busy} onClick={() => go(STEPS[index - 1] || "welcome")}><ArrowLeftIcon weight="bold" /></button>
            <button type="submit" className="po-main" disabled={busy}>{busy ? "Sending code…" : step === "accept" ? "Sign agreement" : NEXT[STEPS[index + 1]]}</button></footer>
        </form>}
    {asking && !data.signed && <CodeDialog first={first} ending={data.phone?.slice(-2)} code={form.code} busy={busy} problem={problem?.message} onCode={value => set("code", value)} onSign={sign} onResend={sendCode} onClose={() => { setAsking(false); setProblem(null); }} />}
  </main>;
}
