import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, CopyIcon, DownloadSimpleIcon, PaperPlaneTiltIcon, PencilSimpleIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { SignaturePad } from "@/components/SignaturePad";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PARTNER_TERMS_DRAFT } from "@/content/partnerTermsDraft";
import { addEmails, BASES, CHECKS, commissionProblem, commissionWords, goodEmail, onboardingState, partnerError, STAGES } from "@/lib/partnerAdmin";
import { joined } from "@/lib/partnerOnboarding";
import { approvePartner, approvePartnerTerms, askPartnerToFix, cancelPartnerInvitation, getPartnerAgreementPdf, getPartnerCheque, getPartnerOnboarding, getPartnerTerms, invitePartner, saveOnboardingChecks } from "@/services/partner-service";

/** Online onboarding for one partner: invite, follow, check what they sent, and open their login. */
export function PartnerInvite({ partner, links, start, onSeen, onEdit, onGoToLocations }) {
  const queryClient = useQueryClient(), queryKey = ["partner", partner.id, "onboarding"];
  const status = useQuery({ queryKey, queryFn: () => getPartnerOnboarding(partner.id) });
  const [open, setOpen] = useState(Boolean(start)), [link, setLink] = useState(null), [cancelling, setCancelling] = useState(false);
  const fresh = data => { queryClient.setQueryData(queryKey, data); queryClient.invalidateQueries({ queryKey: ["partner-onboarding"] }); };
  const cancel = useMutation({ mutationFn: () => cancelPartnerInvitation(partner.id), onSuccess: data => { fresh(data); setLink(null); setCancelling(false); toast.success("Invitation cancelled"); } });
  const download = useMutation({
    mutationFn: () => getPartnerAgreementPdf(partner.id),
    onSuccess: file => { const url = URL.createObjectURL(file), a = document.createElement("a"); a.href = url; a.download = `${partner.displayName} agreement.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); },
    onError: () => toast.error("The agreement couldn't be downloaded. Try again."),
  });
  const close = () => { setOpen(false); onSeen?.(); };
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast.success("Link copied"); } catch { toast.error("Couldn't copy the link."); } };
  if (status.isPending) return null;
  if (status.isError) return <p className="kh-error">Onboarding couldn&apos;t be loaded. <button type="button" className="kh-link" onClick={() => status.refetch()}>Try again</button></p>;
  const { invitation, commission, signedBefore, defaultCc } = status.data, state = onboardingState(invitation), signed = invitation?.status === "COMPLETED", waiting = signed && !invitation.approvedAt;

  return <section className={`pa-invite is-${state.key}`} aria-label="Online onboarding">
    <div><h3>{state.title}</h3><p>{state.text}</p>{!signed && invitation?.cc?.length > 0 && <p>Copied: {invitation.cc.join(", ")}</p>}</div>
    {state.stage && <ol className="pa-track" aria-label={`Now: ${STAGES[state.stage]}`}>{Object.entries(STAGES).map(([key, label], n) => { const at = Object.keys(STAGES).indexOf(state.stage); return <li key={key} data-stage={key} className={n < at || state.stage === "live" ? "was" : n === at ? "now" : ""}><i aria-hidden="true">{(n < at || state.stage === "live") && <CheckIcon weight="bold" />}</i>{label}</li>; })}</ol>}
    {waiting && <PartnerChecks key={invitation.id} partner={partner} invitation={invitation} onSaved={fresh} onEdit={onEdit} />}
    <div className="pa-acts">{!signed && <button type="button" className={`kh-btn ${["invited", "opened"].includes(state.key) ? "" : "kh-go"}`} onClick={() => setOpen(true)}><PaperPlaneTiltIcon weight="fill" />{invitation ? "Send again" : "Invite"}</button>}
      {!signed && link && !invitation?.expired && <button type="button" className="kh-btn" onClick={copy}><CopyIcon weight="bold" />Copy link</button>}
      {(signed || signedBefore) && <button type="button" className="kh-btn" disabled={download.isPending} onClick={() => download.mutate()}><DownloadSimpleIcon weight="bold" />{signed ? "Agreement" : "Earlier agreement"}</button>}
      {state.key === "live" && <button type="button" className="kh-btn" onClick={() => setOpen(true)}>New agreement</button>}
      {!signed && invitation && <button type="button" className="kh-link" aria-expanded={cancelling} onClick={() => { cancel.reset(); setCancelling(!cancelling); }}>Cancel invitation</button>}</div>
    {cancelling && <div className="pa-cancel"><p>Their link will stop working.</p>{cancel.isError && <p role="alert" className="kh-error">{partnerError(cancel.error, "It wasn't cancelled. Try again.")}</p>}
      <div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setCancelling(false)}>Keep it</button><button type="button" className="kh-btn kh-danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Stop the link</button></div></div>}
    {open && <InviteSheet partner={partner} links={links} commission={commission} previous={invitation} renew={Boolean(signedBefore)} defaultCc={defaultCc} onClose={close} onEdit={() => { close(); onEdit(); }} onGoToLocations={() => { close(); onGoToLocations(); }}
      onSent={data => { setLink(data.link); close(); queryClient.invalidateQueries({ queryKey }); queryClient.invalidateQueries({ queryKey: ["partner-onboarding"] }); if (data.emailState === "SENT") toast.success(`Invitation emailed to ${partner.primaryContactEmail}`); else toast.error("The email didn't go out. Copy the link and send it yourself."); }} />}
  </section>;
}
PartnerInvite.propTypes = { partner: PropTypes.object.isRequired, links: PropTypes.array, start: PropTypes.bool, onSeen: PropTypes.func, onEdit: PropTypes.func.isRequired, onGoToLocations: PropTypes.func.isRequired };

/** What to look at before the partner's login opens. Each tick is saved, so two people can share the work. */
function PartnerChecks({ partner, invitation, onSaved, onEdit }) {
  const [asking, setAsking] = useState(false), [note, setNote] = useState(""), [picture, setPicture] = useState(null);
  const values = { company: [partner.legalName, [partner.registeredAddress, partner.city, partner.pincode].filter(Boolean).join(", "), partner.gstin && `GSTIN ${partner.gstin}`], signer: [`${invitation.acceptedName}, ${invitation.acceptedTitle || "role not given"}`], pan: [partner.pan], bank: [partner.accountHolderName, [partner.bankName, partner.maskedAccountNumber, partner.ifsc].filter(Boolean).join(", ")] };
  const save = useMutation({ mutationFn: done => saveOnboardingChecks(partner.id, done), onSuccess: onSaved, onError: error => toast.error(partnerError(error, "That tick wasn't saved. Try again.")) });
  const approve = useMutation({ mutationFn: () => approvePartner(partner.id), onSuccess: data => { onSaved(data); toast.success(`${partner.displayName} is live. We've emailed them.`); } });
  const fix = useMutation({ mutationFn: () => askPartnerToFix(partner.id, note.trim()), onSuccess: data => { if (data.emailState !== "SENT") { toast.error("The email may not have gone out. Try again."); return; } setAsking(false); setNote(""); toast.success("Emailed. Their reply comes to your inbox."); } });
  const cheque = useMutation({ mutationFn: () => getPartnerCheque(partner.id), onSuccess: file => setPicture(URL.createObjectURL(file)), onError: () => toast.error("The photo couldn't be opened. Try again.") });
  const done = save.isPending ? save.variables : invitation.checks, left = invitation.needed.filter(key => !done.includes(key)).length;
  const closePicture = () => { URL.revokeObjectURL(picture); setPicture(null); };

  return <div className="pa-checks">
    {invitation.needed.map(key => <div key={key}><label><input type="checkbox" checked={done.includes(key)} disabled={save.isPending || approve.isPending} onChange={e => save.mutate(e.target.checked ? [...done, key] : done.filter(item => item !== key))} /><span><b>{CHECKS[key][0]}</b><small>{CHECKS[key][1]}</small>{values[key].filter(Boolean).map(value => <span key={value} className="pa-value">{value}</span>)}</span></label>
      {key === "bank" && invitation.hasCheque && <button type="button" className="kh-link" disabled={cheque.isPending} onClick={() => cheque.mutate()}>See cheque</button>}</div>)}
    {approve.isError && <p role="alert" className="kh-error">{partnerError(approve.error, "That didn't work. Try again.")}</p>}
    {asking ? <form className="pa-fix" onSubmit={e => { e.preventDefault(); if (note.trim() && !fix.isPending) fix.mutate(); }}><label>What should they send or correct?<textarea rows={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>{fix.isError && <p role="alert" className="kh-error">{partnerError(fix.error, "It wasn't sent. Try again.")}</p>}<div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setAsking(false)}>Not now</button><button type="submit" className="kh-btn kh-go" disabled={!note.trim() || fix.isPending}>{fix.isPending ? "Sending…" : "Email them"}</button></div></form>
      : <div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setAsking(true)}>Ask to fix</button><button type="button" className="kh-btn kh-go" disabled={left > 0 || save.isPending || approve.isPending} onClick={() => approve.mutate()}>{approve.isPending ? "Opening…" : left ? `${left} ${left === 1 ? "check" : "checks"} left` : "Make live"}</button></div>}
    <button type="button" className="kh-link" onClick={onEdit}>Edit their details</button>
    {picture && <Dialog open onOpenChange={o => { if (!o) closePicture(); }}><DialogContent className="kh kh-sheet pa sm:max-w-2xl" initialFocus={false}><DialogTitle className="kh-title">Cheque or passbook</DialogTitle><img className="pa-cheque" src={picture} alt={`Cheque or passbook from ${partner.displayName}`} /></DialogContent></Dialog>}
  </div>;
}
PartnerChecks.propTypes = { partner: PropTypes.object.isRequired, invitation: PropTypes.object.isRequired, onSaved: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired };

/** Type or paste emails with commas. Each becomes a tag; one that isn't right turns red. */
function CopyList({ value, onChange }) {
  const [typed, setTyped] = useState("");
  const take = text => { onChange(addEmails(value, text)); setTyped(""); };
  return <div className="pa-cc">
    {value.length > 0 && <ul>{value.map(email => <li key={email} className={goodEmail(email) ? "" : "bad"}><span>{email}</span><button type="button" aria-label={`Remove ${email}`} onClick={() => onChange(value.filter(item => item !== email))}><XIcon weight="bold" /></button></li>)}</ul>}
    <input type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Copy to, separated by commas" placeholder="Emails, separated by commas" value={typed}
      onChange={e => { if (/[,;\n]/.test(e.target.value)) take(e.target.value); else setTyped(e.target.value); }} onKeyDown={e => { if (e.key === "Enter" && typed.trim()) { e.preventDefault(); take(typed); } }} onBlur={() => typed.trim() && take(typed)} />
  </div>;
}
CopyList.propTypes = { value: PropTypes.arrayOf(PropTypes.string).isRequired, onChange: PropTypes.func.isRequired };

function InviteSheet({ partner, links, commission, previous, renew, defaultCc, onSent, onClose, onEdit, onGoToLocations }) {
  const terms = useQuery({ queryKey: ["partner-terms"], queryFn: getPartnerTerms });
  const [paid, setPaid] = useState(() => previous?.ratePercent != null), [rate, setRate] = useState(() => previous?.ratePercent ? String(Number(previous.ratePercent)) : ""), [basis, setBasis] = useState(previous?.basis || "NET_SALES"), [tried, setTried] = useState(false), [editing, setEditing] = useState(false), [preview, setPreview] = useState(false);
  const [cc, setCc] = useState(() => [...new Set([...(defaultCc || []), ...(previous?.cc || [])])]), [always, setAlways] = useState(false);
  const places = (links || []).filter(link => link.status === "ACTIVE"), approved = Boolean(terms.data?.signerName), badCc = cc.some(email => !goodEmail(email)) || cc.length > 10;
  const problem = commission ? null : paid ? (Number(rate) > 0 ? commissionProblem(rate) : "Enter the commission, more than 0.") : null;
  const send = useMutation({ gcTime: 0, mutationFn: () => invitePartner(partner.id, { ...(commission ? {} : { ratePercent: paid ? Number(rate) : 0, basis }), cc, rememberCc: always, renew }), onSuccess: onSent });
  if (editing) return <TermsSheet terms={terms.data} paid={Boolean(commission || paid)} onClose={() => setEditing(false)} />;
  if (preview) return <EmailPreview partner={partner} places={places.map(link => link.locationName)} cc={cc} onClose={() => setPreview(false)} />;
  return <Dialog open onOpenChange={o => { if (!o && !send.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet mx mx-sheet pa sm:max-w-md" initialFocus={false}>
      <header className="pa-invite-head"><DialogTitle className="kh-title">{renew ? "New agreement for" : "Invite"} {partner.displayName}</DialogTitle><p>From onboarding@broandbro.in</p></header>
      <form className="pa-form" noValidate onSubmit={e => { e.preventDefault(); setTried(true); if (!problem && !badCc && places.length && approved && !send.isPending) send.mutate(); }}>
        <dl className="pa-check-list">
          <div><dt>To</dt><dd>{partner.primaryContactName}<small>{partner.primaryContactEmail}<br />{partner.primaryContactPhone}</small></dd><button type="button" className="kh-link" onClick={onEdit}>Edit</button></div>
          <div><dt>Cc</dt><dd><CopyList value={cc} onChange={setCc} />{badCc && <span className="pf-bad" role="alert">{cc.length > 10 ? "Copy up to 10 people." : "Check the email in red."}</span>}{cc.length > 0 && <label className="pa-check"><input type="checkbox" checked={always} onChange={e => setAlways(e.target.checked)} />Copy these people every time</label>}</dd></div>
          <div><dt>For</dt><dd>{places.length ? places.map(link => link.locationName).join(", ") : <span className="pf-bad">No location yet</span>}</dd>{!places.length && <button type="button" className="kh-link" onClick={onGoToLocations}>Assign</button>}</div>
          <div><dt>Agreement</dt><dd>{approved ? <>Signed by {terms.data.signerName}</> : terms.isPending ? "Loading…" : terms.isError ? <span className="pf-bad">Couldn&apos;t be loaded</span> : <span className="pf-bad">{terms.data.version ? "Needs your signature" : "Not ready yet"}</span>}</dd>{terms.isError ? <button type="button" className="kh-link" onClick={() => terms.refetch()}>Try again</button> : terms.isSuccess && <button type="button" className="kh-link" onClick={() => setEditing(true)}>{approved ? "Read" : "Read and sign"}</button>}</div>
          {commission && <div><dt>They earn</dt><dd>{commissionWords(commission.ratePercent, commission.basis)}</dd></div>}
        </dl>
        {!commission && <><label className="ptn-switch"><span>Pay them a commission</span><input type="checkbox" role="switch" checked={paid} onChange={e => setPaid(e.target.checked)} /></label>
          {paid && <><label className="pa-rate"><span>Percent</span><span className="pa-percent"><input type="text" inputMode="decimal" maxLength={6} aria-label="Commission percent" value={rate} onChange={e => setRate(e.target.value)} />%</span></label>
            <div className="pa-basis" role="radiogroup" aria-label="Commission is worked out on">{Object.entries(BASES).map(([key, label]) => <label key={key}><input type="radio" name="basis" checked={basis === key} onChange={() => setBasis(key)} />{label}</label>)}</div></>}
          {tried && problem && <p role="alert" className="pf-bad" style={{ margin: 0 }}>{problem}</p>}
          {paid && <p className="kh-note">They&apos;ll add their PAN, bank account and a cheque photo. It starts the day they sign.</p>}</>}
        {send.isError && <p role="alert" className="kh-error">{partnerError(send.error, "It wasn't sent. Try again.")}</p>}
        <div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setPreview(true)}>See the email</button><button type="submit" className="kh-btn kh-go" disabled={send.isPending || !places.length || !approved}>{send.isPending ? "Sending…" : "Send invitation"}</button></div>
        <p className="kh-note">{previous && previous.status !== "COMPLETED" ? "The earlier link stops working. " : ""}The link works for 7 days. We remind them on day 3 and day 6.</p>
      </form>
    </DialogContent>
  </Dialog>;
}
InviteSheet.propTypes = { partner: PropTypes.object.isRequired, links: PropTypes.array, commission: PropTypes.object, previous: PropTypes.object, renew: PropTypes.bool, defaultCc: PropTypes.arrayOf(PropTypes.string), onSent: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired, onGoToLocations: PropTypes.func.isRequired };

/** How the invitation looks when it arrives. The words match OperatorEmailService. */
function EmailPreview({ partner, places, cc, onClose }) {
  const first = partner.primaryContactName.trim().split(/\s+/)[0];
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet pa pa-mail sm:max-w-md" initialFocus={false}>
      <header><DialogTitle className="kh-title">{first}, your Bro &amp; Bro invitation is ready</DialogTitle><p>To {partner.primaryContactEmail}{cc.length > 0 && <><br />Cc {cc.join(", ")}</>}</p></header>
      <div className="pa-mail-top"><img src="/email/logo-white.png" alt="Bro & Bro" /><p>{partner.displayName}, let&apos;s open your food court.</p><img src="/email/partner-start.png" alt="An office building with a planned food court drawn in gold" /></div>
      <div className="pa-mail-body"><p>Hello {first},</p><p>You give the space, and we run the food court at <b>{joined(places) || "your location"}</b>. Our side is already signed. Please read the agreement, add your company details and sign online.</p><span className="pa-mail-button">Open your invitation</span><small>It takes about 5 minutes. Signing needs a code sent to {first}&apos;s WhatsApp, so only {first} can sign.</small></div>
      <button type="button" className="kh-btn pa-wide" onClick={onClose}>Back to the invitation</button>
    </DialogContent>
  </Dialog>;
}
EmailPreview.propTypes = { partner: PropTypes.object.isRequired, places: PropTypes.arrayOf(PropTypes.string).isRequired, cc: PropTypes.arrayOf(PropTypes.string).isRequired, onClose: PropTypes.func.isRequired };

/** The owner's own wording and signature. Nothing goes to a partner until both are saved here. */
function TermsSheet({ terms, paid, onClose }) {
  const queryClient = useQueryClient(), saved = { body: terms?.body || "", signerName: terms?.signerName || "", signerTitle: terms?.signerTitle || "", signature: terms?.signature || "" };
  const [form, setForm] = useState({ ...saved, body: saved.body || PARTNER_TERMS_DRAFT }), [signing, setSigning] = useState(false), [reading, setReading] = useState(Boolean(terms?.signerName)), [read, setRead] = useState(false), [tried, setTried] = useState(false);
  const change = patch => setForm(current => ({ ...current, ...patch })), changed = Object.keys(saved).some(key => form[key].trim() !== saved[key].trim());
  const missing = !form.signerName.trim() ? "signerName" : !form.signerTitle.trim() ? "signerTitle" : !form.signature ? "signature" : null;
  const approve = useMutation({ mutationFn: () => approvePartnerTerms(form), onSuccess: data => { queryClient.setQueryData(["partner-terms"], data); toast.success("Agreement saved and signed"); onClose(); } });
  const save = () => { setTried(true); if (!missing && read) approve.mutate(); };
  if (reading) return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mx pa pa-terms sm:max-w-2xl" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">What they sign</DialogTitle></header>
      <article className="pa-read" tabIndex={0} aria-label="Agreement">{((paid ? null : terms.plainBody) || terms.body).split(/\n{2,}/).map((block, n) => { const [head, ...rest] = block.split("\n"); return rest.length && head.length < 80 ? <section key={n}><h3>{head}</h3><p>{rest.join("\n")}</p></section> : <p key={n}>{block}</p>; })}
        <figure><img src={terms.signature} alt={`Signature of ${terms.signerName}`} /><figcaption><b>{terms.signerName}</b>{terms.signerTitle}, for Bro &amp; Bro</figcaption></figure></article>
      <footer className="iv-foot"><button type="button" className="kh-btn" onClick={() => setReading(false)}><PencilSimpleIcon weight="bold" />Edit</button><button type="button" className="kh-btn kh-go" style={{ flex: 1 }} onClick={onClose}>Done</button></footer>
    </DialogContent>
  </Dialog>;
  return <Dialog open onOpenChange={o => { if (!o && !approve.isPending) onClose(); }}>
    <DialogContent className={`kh kh-sheet pf mx pa ${signing ? "pa-signing" : "pa-terms"} sm:max-w-2xl`} initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">{signing ? "Sign for Bro & Bro" : "Your agreement, for every partner"}</DialogTitle></header>
      {!signing ? <>
        {form.body === PARTNER_TERMS_DRAFT && form.body !== saved.body ? <p className="pa-draft"><b>This is a starting draft, not legal advice.</b> Check the responsibilities, payment time and notice period, and have a lawyer read it.</p>
          : saved.body && saved.body !== PARTNER_TERMS_DRAFT && form.body === saved.body && <p className="pa-draft">There&apos;s a newer draft that covers food operators and each side&apos;s responsibilities. <button type="button" className="kh-link" onClick={() => change({ body: PARTNER_TERMS_DRAFT })}>Use the new draft</button></p>}
        <p className="pa-draft is-calm">Parts about money are left out for partners you don&apos;t pay.</p>
        <textarea aria-label="Terms and conditions" value={form.body} maxLength={30000} onChange={e => change({ body: e.target.value })} />
        <footer className="iv-foot"><button type="button" className="kh-btn kh-go" style={{ flex: 1 }} disabled={!form.body.trim()} onClick={() => setSigning(true)}>{saved.signature ? "Next: check signature" : "Next: sign"}</button></footer></>
        : <><div className="pf-body">
          <p className="kh-note mx-full">Your signature goes on every agreement you send, dated when you send it. The partner signs next to it.</p>
          <label className="kh-field mx-full">Your name<input type="text" autoComplete="name" maxLength={160} value={form.signerName} onChange={e => change({ signerName: e.target.value })} />{tried && missing === "signerName" && <span className="pf-bad">Enter your name.</span>}</label>
          <label className="kh-field mx-full">Your role<input type="text" autoComplete="off" maxLength={120} placeholder="Designated Partner" value={form.signerTitle} onChange={e => change({ signerTitle: e.target.value })} />{tried && missing === "signerTitle" && <span className="pf-bad">Enter your role.</span>}</label>
          <div className="mx-full"><span className="mx-label">Your signature</span><SignaturePad label="Your signature" name={form.signerName} value={form.signature} invalid={tried && missing === "signature"} onChange={signature => change({ signature })} />{tried && missing === "signature" && <span className="pf-bad" role="alert">Add your signature.</span>}</div>
          {changed && <label className="pa-check mx-full"><input type="checkbox" checked={read} onChange={e => setRead(e.target.checked)} />I&apos;ve read the agreement and can sign for Bro &amp; Bro</label>}
        </div>
          {approve.isError && <p role="alert" className="iv-alert">{partnerError(approve.error, "It wasn't saved. Try again.")}</p>}
          <footer className="iv-foot"><button type="button" className="kh-btn" disabled={approve.isPending} onClick={() => setSigning(false)}>Back</button><button type="button" className="kh-btn kh-go" style={{ flex: 1 }} disabled={approve.isPending || (changed && !read)} onClick={() => changed ? save() : onClose()}>{approve.isPending ? "Saving…" : changed ? "Save and sign" : "Done"}</button></footer></>}
    </DialogContent>
  </Dialog>;
}
TermsSheet.propTypes = { terms: PropTypes.object, paid: PropTypes.bool, onClose: PropTypes.func.isRequired };
