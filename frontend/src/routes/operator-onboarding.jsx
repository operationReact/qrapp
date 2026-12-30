import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { ArrowLeftIcon, ArrowRightIcon, DownloadSimpleIcon, PencilSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { AgreementPaper } from "@/components/agreement/AgreementPaper";
import { SignaturePad } from "@/components/SignaturePad";
import { CodeDialog, CompanySignature } from "@/components/partner-onboarding/CodeDialog";
import { PartnerScene } from "@/components/partner-onboarding/PartnerScene";
import { Mine, OurReply, ReviewSuggestions, SuggestDialog, WaitingForReply } from "@/components/partner-onboarding/Suggestions";
import { countOf, keep, newKey, toSend } from "@/lib/partnerSuggestions";
import { BankStep, BusinessStep, Good } from "@/components/operator-onboarding/BusinessStep";
import { SetPassword } from "@/components/operator-onboarding/SetPassword";
import { baseURL } from "@/services";
import { bankOf, detailsOf, draftOf, EMPTY_SIGNING, formFrom, gstFacts, hasExtras, operatorError, PAID, problemAfter, problemsOf, serverProblems, signingOf, STEPS, suggestionParts, typeFrom } from "@/lib/operatorOnboarding";
import { operatorTheme } from "@/lib/partnerScene";
import "@/styles/partner-onboarding.css";
import "@/styles/operator-journey.css";
import "@/styles/signature-pad.css";

export const Route = createFileRoute("/operator-onboarding")({ component: OperatorOnboarding });
// Its own client: this page works without signing in and must never send someone else's session.
const client = axios.create({ baseURL, timeout: 30000 }), prefix = "/api/public/operator-onboarding/";
const HEADINGS = { review: "Your suggestions", waiting: "We’ve got your suggestions", business: "Your business", bank: "Your bank account", accept: "Sign the agreement" };
const NEXT = { business: "Next: business", bank: "Next: bank", accept: "Next: sign" };
/** The two buildings and the food court between them. Each step finishes a part; their signature cuts the ribbon. */
const SCENES = { terms: "terms", review: "terms", business: "company", bank: "bank", accept: "accept" };
const draftKey = data => `operator-onboarding-${data.offerHash?.slice(0, 16)}`;
const savedDraft = data => { try { return JSON.parse(localStorage.getItem(draftKey(data))) || {}; } catch { return {}; } };
/** Suggestions not sent yet, kept on this phone for this exact wording. */
const asksKey = data => `operator-suggestions-${data.offerHash?.slice(0, 16)}`;
const savedAsks = data => { try { const saved = JSON.parse(localStorage.getItem(asksKey(data))); return Array.isArray(saved) ? saved : []; } catch { return []; } };

function OperatorOnboarding() {
  const [link] = useState(() => { const hash = new URLSearchParams(window.location.hash.slice(1)); return { token: hash.get("token") || "", activate: hash.get("mode") === "activate" }; });
  const { token } = link, valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  const [data, setData] = useState(null), [failure, setFailure] = useState(valid ? "" : "This link isn't complete. Open it again from the email."), [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState(EMPTY_SIGNING), [step, setStep] = useState("terms"), [problems, setProblems] = useState({}), [wrong, setWrong] = useState(""), [arrived, setArrived] = useState(false), [board, setBoard] = useState(""), [busy, setBusy] = useState(false), [asking, setAsking] = useState(false), [mine, setMine] = useState(null), [items, setItems] = useState([]), [writing, setWriting] = useState(null);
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
      if (found.details) { const filled = { ...formFrom(found.details, found.contactName), ...savedDraft(found) }; setForm(filled); setBoard(filled.tradeName || filled.legalName || found.businessName); }
      if (!found.signed && !found.waiting) setItems(savedAsks(found));
      // Straight to what needs doing: our reply to their suggestions, or the details to correct.
      if (found.reviewNote && !found.signed && !found.waiting && !found.suggestions?.length) setStep("business");
    }).catch(error => { if (live) setFailure(operatorError(error, "This page couldn't be loaded. Check your internet and try again.")); });
    return () => { live = false; };
  }, [token, valid, link.activate, attempt]);
  useEffect(() => { if (moved.current) { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step, data?.signed, data?.waiting]);

  const clear = () => { setProblems({}); setWrong(""); }, index = step === "review" ? 0 : STEPS.indexOf(step), later = step === "business" && !data?.signed;
  // What they type about the business is kept on this phone until it is saved with Next.
  useEffect(() => { if (later) try { localStorage.setItem(draftKey(data), JSON.stringify(draftOf(form))); } catch { /* Only a convenience. */ } }, [later, data, form]);
  const go = next => { moved.current = true; setArrived(true); clear(); if (next === "bank" && !data.bankEnding) setForm(now => ({ ...now, accountHolder: now.accountHolder || now.legalName })); setStep(next); };
  const ALSO = { hasFssai: "fssai", hasGst: "gstin" };
  const set = (key, value) => {
    setWrong(""); setProblems(now => { if (!now[key] && !now[ALSO[key]]) return now; const left = { ...now }; delete left[key]; delete left[ALSO[key]]; return left; });
    setForm(now => { const next = { ...now, [key]: value }; if (key === "gstin" && !now.state) next.state = gstFacts(value)?.state || ""; if (key === "ifsc" && (!now.bankName || now.bankName === bankOf(now.ifsc))) next.bankName = bankOf(value); return next; });
  };
  const left = (key, value) => {
    if (key === "legalName" && !form.businessType && typeFrom(value)) set("businessType", typeFrom(value));
    if (["legalName", "tradeName"].includes(key)) setBoard(form.tradeName.trim() || form.legalName.trim() || data.businessName);
    const found = problemAfter(step, key, form, data); if (found) setProblems(now => ({ ...now, [key]: found }));
  };
  /** digits and code: only what such a number can hold, so one pasted with spaces keeps all of it. of: how long it is. good: what to say once it is right. */
  const field = (name, label, { full, hint, digits, code, of, good, maxLength, ...input } = {}) => { const bad = problems[name]; return <label className={`po-field ${full ? "po-full" : ""}`}><span className="oj-label">{label}{of && form[name].length > 0 && form[name].length < of && <i>{form[name].length} of {of}</i>}</span>
    <input id={`po-${name}`} type="text" autoComplete="off" inputMode={digits ? "numeric" : undefined} autoCapitalize={code ? "characters" : undefined} maxLength={digits || code ? undefined : maxLength} aria-invalid={Boolean(bad) || undefined} value={form[name]} onBlur={event => left(name, event.target.value)} onChange={event => set(name, digits ? event.target.value.replace(/\D/g, "").slice(0, maxLength) : code ? event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, maxLength) : event.target.value)} {...input} />
    {bad ? <span className="po-bad" role="alert">{bad}</span> : good ? <Good>{good}</Good> : hint && <span>{hint}</span>}</label>; };
  const show = found => { const first = Object.keys(found)[0], at = document.getElementById(`po-${first}`); at?.focus({ preventScroll: true }); at?.scrollIntoView({ block: "center", behavior: "smooth" }); };
  async function download() {
    try {
      const { data: file } = await post("document", {}, { responseType: "blob" }), url = URL.createObjectURL(file), a = document.createElement("a");
      a.href = url; a.download = data.signed ? "Bro and Bro operator agreement.pdf" : "Bro and Bro operator agreement for review.pdf"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { setWrong("The PDF couldn't be downloaded. Try again."); }
  }
  const parts = data?.terms ? suggestionParts(data.terms) : [], replied = data?.waiting ? [] : data?.suggestions || [], updated = replied.filter(entry => entry.status === "AGREED").map(entry => entry.newText);
  const asks = next => { setItems(next); if (!next.length && step === "review") go("terms"); try { if (next.length) localStorage.setItem(asksKey(data), JSON.stringify(next)); else localStorage.removeItem(asksKey(data)); } catch { /* Only a convenience. */ } };
  const writeNew = entry => setWriting({ key: entry?.key || newKey(items), part: null, entry }), writeOn = part => setWriting({ key: String(part.index), part, entry: items.find(entry => entry.key === String(part.index)) }), drop = key => asks(items.filter(entry => entry.key !== key));
  /** Under each part: what they asked for there, or a way to ask. */
  const below = n => { const part = parts[n], own = items.find(entry => entry.key === String(n)); return part && <div className="oj-suggest">{updated.includes(part.text) && <span className="po-tag is-yes">Updated</span>}{own ? <Mine entry={own} onEdit={() => writeOn(part)} onRemove={() => drop(own.key)} /> : <button type="button" className="po-link" aria-label={`Suggest a change to ${part.heading}`} onClick={() => writeOn(part)}><PencilSimpleIcon weight="bold" />Suggest a change</button>}</div>; };
  async function sendAsks() {
    setBusy(true); clear();
    try { const { data: found } = await post("suggest", { offerHash: data.offerHash, items: toSend(items) }); asks([]); moved.current = true; setData(found); setStep("terms"); }
    catch (error) { setWrong(operatorError(error, "Your suggestions weren't sent. Try again.")); } finally { setBusy(false); }
  }
  async function takeBack() {
    setBusy(true); clear();
    try { const { data: found } = await post("withdraw"); setData(found); go("terms"); }
    catch (error) { setWrong(operatorError(error, "That didn't work. Try again.")); } finally { setBusy(false); }
  }
  async function sendCode() {
    setBusy(true); clear();
    try { await post("code"); setAsking(true); } catch (error) {
      // A code that went out a moment ago still works, so let them type it.
      const recent = error?.response?.data?.message === "resend_cooldown";
      if (recent) setAsking(true);
      const message = operatorError(error, "The code wasn't sent. Try again."); if (asking || recent) setProblems({ code: message }); else setWrong(message);
    } finally { setBusy(false); }
  }
  async function next(event) {
    event.preventDefault();
    if (busy) return;
    if (step === "review") { await sendAsks(); return; }
    if (step === "terms" && items.length) { go("review"); return; }
    const found = problemsOf(step, form, data);
    setProblems(found); setWrong("");
    if (Object.keys(found).length) { show(found); return; }
    if (step === "business" && !await saveDetails()) return;
    if (step === "accept") await sendCode(); else go(STEPS[index + 1]);
  }
  /** Kept on the invitation, so the link opens with it again on any phone. */
  async function saveDetails() {
    setBusy(true);
    try { await post("details", detailsOf(form)); setBoard(form.tradeName.trim() || form.legalName.trim()); return true; }
    catch (error) { const found = serverProblems(error); if (found) { setProblems(found); show(found); } else setWrong(operatorError(error, "Your details weren't saved. Check your internet and try again.")); return false; }
    finally { setBusy(false); }
  }
  async function sign() {
    if (busy) return;
    if (!/^\d{6}$/.test(form.code)) { setProblems({ code: "Enter the 6 digits from WhatsApp." }); return; }
    setBusy(true); clear();
    try {
      await post("sign", { ...signingOf(form), offerHash: data.offerHash }, { timeout: 60000 });
      try { localStorage.removeItem(draftKey(data)); } catch { /* Nothing was kept. */ }
      setMine({ name: form.acceptedName, business: form.legalName, picture: form.signature }); setForm(EMPTY_SIGNING); setAsking(false); moved.current = true;
      setData(current => ({ ...current, signed: true }));
    } catch (error) { setForm(now => ({ ...now, code: "" })); setProblems({ code: operatorError(error, "This wasn't sent. Try again.") }); } finally { setBusy(false); }
  }

  if (failure || !data) return <main className="po po-plain oj"><meta name="referrer" content="no-referrer" /><section className="po-stage"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" /><PartnerScene scene="plan" theme={operatorTheme("")} /></section>
    <section className="po-sheet" role={failure ? undefined : "status"}>{failure ? <div className="po-body"><h1>We couldn&apos;t open this</h1><p>{failure}</p><p>Need help? Email <a href="mailto:admin@broandbro.in">admin@broandbro.in</a></p>{valid && <button type="button" className="po-main" onClick={() => { setFailure(""); setAttempt(n => n + 1); }}>Try again</button>}</div> : <div className="po-body"><p>Opening your agreement…</p></div>}</section></main>;
  if (link.activate) return <SetPassword data={data} post={post} />;

  const first = (data.contactName || "").trim().split(/\s+/)[0], name = first ? `, ${first}` : "", view = data.signed ? "done" : data.waiting ? "waiting" : step, big = view === "terms" || view === "done", count = Object.keys(problems).filter(key => key !== "code").length;
  const film = view === "done" ? "soon" : view === "terms" && !arrived ? "arrive" : undefined;

  return <main className={`po oj ${big ? "is-big" : ""} is-${view}`}><meta name="referrer" content="no-referrer" />
    <section className="po-stage">
      <header className="po-top"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" />{view === "terms" && <span>For {data.contactName}</span>}</header>
      <div className="po-title">
        {!["done", "waiting"].includes(view) && <><div className="po-dots" aria-hidden="true">{STEPS.map((key, n) => <i key={key} className={`${n <= index ? "on" : ""} ${n === index ? "now" : ""}`} />)}</div><p>Step {index + 1} of {STEPS.length}{view === "terms" && ", your agreement"}</p></>}
        <h1 ref={heading} tabIndex={-1}>{view === "terms" ? `Welcome${name}.` : view === "done" ? `Congratulations${name}. We’re partners.` : HEADINGS[view]}</h1>
      </div>
      <PartnerScene film={film} scene={film ? undefined : SCENES[step]} theme={operatorTheme(board || data.businessName)} label={`The Bro & Bro building and the ${board || data.businessName} building, joined by the food court at ${data.locationName}`} />
    </section>

    {view === "done" ? <section className="po-sheet"><div className="po-body">
        <p className="po-lead">Signed by both sides. {mine ? "A copy is on its way to your email." : "You can download your copy here."}</p>
        {mine && <div className="po-pair"><figure><img src={mine.picture} alt={`Signature of ${mine.name}`} /><figcaption>{mine.business}</figcaption></figure>{data.companySigner && <figure><img src={data.companySigner.signature} alt={`Signature of ${data.companySigner.name}`} /><figcaption>BRO&amp;BRO HOSPITALITY LLP</figcaption></figure>}</div>}
        <ol className="oj-next"><li><b>We check your details</b><span>Your business papers and bank account</span></li><li><b>You set your password</b><span>We&apos;ll email a link to {data.email}</span></li><li><b>You upload your menu</b><span>With a realistic making cost and profit for each item, so that prices stay reasonable</span></li></ol>{wrong && <p role="alert" className="po-bad">{wrong}</p>}</div>
        <footer className="po-foot"><button type="button" className="po-main" onClick={download}><DownloadSimpleIcon weight="bold" />Download agreement</button></footer></section>

      : view === "waiting" ? <section className="po-sheet"><div className="po-body"><WaitingForReply first={first} email={data.email} suggestions={data.suggestions} />{wrong && <p role="alert" className="po-bad">{wrong}</p>}</div>
        <footer className="po-foot"><button type="button" className="po-second" disabled={busy} onClick={takeBack}>{busy ? "One moment…" : "Sign it as it is instead"}</button></footer></section>

        : <form className="po-sheet" noValidate onSubmit={next}><div className="po-body" key={step}>
          {data.reviewNote && ["business", "bank"].includes(step) && <div className="oj-note" role="note"><b>Please correct this</b><p>{data.reviewNote}</p></div>}
          {step === "review" && <ReviewSuggestions items={items} parts={parts} onEdit={entry => entry.part == null ? writeNew(entry) : writeOn(parts[entry.part])} onRemove={drop} />}
          {step === "terms" && <>{replied.length > 0 && <OurReply suggestions={replied} />}<p className="po-lead">To run the food court at <b>{data.locationName}</b> with Bro &amp; Bro. We&apos;ve already signed our side.</p><div><h2>Summary</h2>
            <dl className="po-short"><div><dt>Food court</dt><dd>{data.locationName}</dd></div><div><dt>Operator</dt><dd>Procures, prepares and serves the food</dd></div>{/^\d+\. Service, Staff Conduct and Brand Standards$/m.test(data.terms) && <div><dt>Standards</dt><dd>Respectful service, proper dress with head caps, strict hygiene and Bro &amp; Bro branding, at all times</dd></div>}<div><dt>Bro &amp; Bro decides</dt><dd>The menu and the selling prices</dd></div><div><dt>Payout</dt><dd>{hasExtras(data.terms) ? "Approved making cost plus approved profit, for each item sold" : "Making cost plus the profit you expect. We aim for this on every item"}</dd></div>{hasExtras(data.terms) && <div className="is-extra"><dt>Extra income</dt><dd>A share of the profit on Bro &amp; Bro products, and accepted party orders</dd></div>}{/offers and milestone rewards/i.test(data.terms) && <div><dt>Promotions</dt><dd>Funded in full by Bro &amp; Bro. The payout stays the same</dd></div>}<div><dt>Payment</dt><dd>To the operator&apos;s bank account, {PAID[data.settlementCycle] || PAID.WEEKLY}</dd></div></dl></div>
            <div className="po-terms-head"><h2>Full agreement</h2><button type="button" className="po-link" onClick={download}><DownloadSimpleIcon weight="bold" />PDF</button></div>
            {!replied.length && <p className="po-tip"><b>Want something different?</b> Tap Suggest a change under that part. Nothing is final until you sign.</p>}
            <AgreementPaper title="Food court operator agreement" between={`Between Bro & Bro Hospitality LLP and ${data.businessName || "you"}, for ${data.locationName}`} status="Signed by BRO&BRO HOSPITALITY LLP" body={data.terms} below={below}>
              {items.filter(entry => entry.part == null).map(entry => <Mine key={entry.key} entry={entry} title="A new point" onEdit={() => writeNew(entry)} onRemove={() => drop(entry.key)} />)}
              <button type="button" className="po-add oj-new" onClick={() => writeNew()}>Something missing? Suggest a new point</button>
            </AgreementPaper>
            <CompanySignature signer={data.companySigner} /></>}
          {step === "business" && <BusinessStep form={form} problems={problems} field={field} set={set} />}
          {step === "bank" && <BankStep form={form} ending={data.bankEnding || ""} field={field} />}
          {step === "accept" && <><div className="po-grid">
            {field("acceptedName", "Your full name", { maxLength: 160, autoComplete: "name" })}
            {field("acceptedTitle", "Your role", { maxLength: 120, autoComplete: "organization-title", placeholder: "Owner" })}
            <div className="po-full po-field"><span className="po-label">Your signature cuts the ribbon</span><SignaturePad id="po-signature" label="Your signature" name={form.acceptedName} value={form.signature} invalid={Boolean(problems.signature)} onChange={signature => set("signature", signature)} />{problems.signature && <span className="po-bad" role="alert">{problems.signature}</span>}</div></div>
            <label className="po-agree"><input id="po-accepted" type="checkbox" checked={form.accepted} onChange={event => set("accepted", event.target.checked)} /><span>I&apos;ve read the agreement, my details are correct, and I can sign for <b>{form.legalName}</b>. I agree that Bro &amp; Bro decides the menu and the selling prices.</span></label>
            {problems.accepted && <p role="alert" className="po-bad">{problems.accepted}</p>}
            <p className="po-small">We record your name, the time and your internet address with this agreement. <button type="button" className="po-link" onClick={() => go("terms")}>Read it again</button></p></>}
          </div>
          <footer className="po-foot">{(count > 0 || wrong) && <div className="oj-stop" role="alert"><button type="button" className="oj-fix" onClick={() => count > 0 && show(problems)}><WarningCircleIcon weight="fill" aria-hidden="true" /><span>{wrong || `${count} ${count === 1 ? "thing" : "things"} to correct`}</span>{count > 0 && <b>Show me</b>}</button></div>}
            {(index > 0 || step === "review") && <button type="button" className="po-back" aria-label="Back" disabled={busy} onClick={() => go(step === "review" ? "terms" : STEPS[index - 1])}><ArrowLeftIcon weight="bold" /></button>}
            <button type="submit" className="po-main" disabled={busy}>{busy ? step === "accept" ? "Sending code…" : step === "review" ? "Sending…" : "Saving…" : step === "review" ? `Send ${countOf(items.length)}` : step === "terms" && items.length ? `Check ${countOf(items.length)}` : step === "accept" ? "Sign agreement" : <>{NEXT[STEPS[index + 1]]}<ArrowRightIcon weight="bold" aria-hidden="true" /></>}</button></footer>
        </form>}
    {writing && <SuggestDialog key={writing.key} part={writing.part} entry={writing.entry} onClose={() => setWriting(null)} onSave={(want, why) => { asks(keep(items, { key: writing.key, part: writing.part?.index ?? null, want, why })); setWriting(null); }} />}
    {asking && !data.signed && <CodeDialog first={first} ending={data.phone?.slice(-2)} code={form.code} busy={busy} problem={problems.code} onCode={value => set("code", value)} onSign={sign} onResend={sendCode} onClose={() => { setAsking(false); clear(); }} />}
  </main>;
}
