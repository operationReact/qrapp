import { useState } from "react";
import PropTypes from "prop-types";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { PartnerScene } from "@/components/partner-onboarding/PartnerScene";
import { operatorTheme } from "@/lib/partnerScene";
import { operatorError, passwordProblem } from "@/lib/operatorOnboarding";

/** Approved: the operator chooses a password. Agreements signed on paper before online signing are read and accepted here first. */
export function SetPassword({ data, post }) {
  const [password, setPassword] = useState(""), [again, setAgain] = useState(""), [accepted, setAccepted] = useState(data.signedOnline), [read, setRead] = useState(!data.agreementRequired);
  const [problem, setProblem] = useState(null), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  const first = (data.contactName || "").trim().split(/\s+/)[0];
  async function download() {
    try { const { data: file } = await post("agreement-pdf", {}, { responseType: "blob" }), url = URL.createObjectURL(file), a = document.createElement("a"); a.href = url; a.download = "Bro and Bro operator agreement.pdf"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); setRead(true); }
    catch { setProblem(["form", "The PDF couldn't be downloaded. Try again."]); }
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const wrong = passwordProblem(password, again) || (!accepted && ["form", read ? "Tick the box to continue." : "Download and read the agreement first."]);
    if (wrong) { setProblem(wrong); document.getElementById(`po-${wrong[0]}`)?.focus(); return; }
    setBusy(true); setProblem(null);
    try { await post("activate", { password, accepted: true, agreementHash: data.agreementHash || null }); setPassword(""); setAgain(""); setDone(true); window.scrollTo(0, 0); }
    catch (error) { setProblem(["form", operatorError(error, "It wasn't saved. Try again.")]); } finally { setBusy(false); }
  }
  const field = (id, label, value, change, hint) => <label className="po-field po-full">{label}<input id={`po-${id}`} type="password" autoComplete="new-password" maxLength={72} value={value} aria-invalid={problem?.[0] === id || undefined} onChange={event => { setProblem(null); change(event.target.value); }} />{problem?.[0] === id ? <span className="po-bad" role="alert">{problem[1]}</span> : hint && <span>{hint}</span>}</label>;

  return <main className="po is-big oj"><meta name="referrer" content="no-referrer" />
    <section className="po-stage"><header className="po-top"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" /><span>{data.locationName}</span></header>
      <div className="po-title"><h1>{done ? "You’re all set." : `You’re approved${first ? `, ${first}` : ""}.`}</h1></div><PartnerScene film="open" theme={operatorTheme(data.legalName)} label={`The food court at ${data.locationName}, open`} /></section>
    {done ? <section className="po-sheet"><div className="po-body"><p className="po-lead">Sign in with <b>{data.phone}</b> and your new password.</p><div className="po-offer is-free"><b>First thing to do: upload your menu</b><span>Give a realistic making cost and a realistic profit for each item, so that menu prices stay reasonable. We review them and set the selling price.</span></div></div>
      <footer className="po-foot"><a className="po-main" href="/login">Sign in</a></footer></section>
      : <form className="po-sheet" noValidate onSubmit={save}><div className="po-body"><p className="po-lead">Choose a password for your account at <b>{data.locationName}</b>. You&apos;ll sign in with {data.phone}.</p>
        {!data.signedOnline && <><dl className="po-short"><div><dt>Agreement</dt><dd>{data.agreementReference}</dd></div></dl>
          {data.agreementRequired && <button type="button" className="po-link" onClick={download}><DownloadSimpleIcon weight="bold" />Download the signed agreement</button>}
          <label className="po-agree"><input type="checkbox" checked={accepted} disabled={!read} onChange={event => { setProblem(null); setAccepted(event.target.checked); }} /><span>I&apos;ve read the agreement and accept it.</span></label></>}
        <div className="po-grid">{field("password", "New password", password, setPassword, "At least 12 characters")}{field("again", "New password again", again, setAgain)}</div>{problem?.[0] === "form" && <p role="alert" className="po-bad">{problem[1]}</p>}</div>
        <footer className="po-foot"><button type="submit" className="po-main" disabled={busy}>{busy ? "Saving…" : "Open my account"}</button></footer></form>}
  </main>;
}
SetPassword.propTypes = { data: PropTypes.object.isRequired, post: PropTypes.func.isRequired };
