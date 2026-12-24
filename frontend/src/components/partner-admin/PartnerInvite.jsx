import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircleIcon, CopyIcon, DownloadSimpleIcon, EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { SignaturePad } from "@/components/SignaturePad";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PARTNER_TERMS_DRAFT } from "@/content/partnerTermsDraft";
import { BASES, commissionProblem, commissionWords, onboardingState, partnerError } from "@/lib/partnerAdmin";
import { approvePartnerTerms, cancelPartnerInvitation, getPartnerAgreementPdf, getPartnerOnboarding, getPartnerTerms, invitePartner } from "@/services/partner-service";

/** Online onboarding for one partner: invite, follow, and keep the accepted agreement. */
export function PartnerInvite({ partner, links, start, onSeen, onEdit, onGoToLocations }) {
  const queryClient = useQueryClient(), queryKey = ["partner", partner.id, "onboarding"];
  const status = useQuery({ queryKey, queryFn: () => getPartnerOnboarding(partner.id) });
  const [open, setOpen] = useState(Boolean(start)), [link, setLink] = useState(null), [cancelling, setCancelling] = useState(false);
  const cancel = useMutation({ mutationFn: () => cancelPartnerInvitation(partner.id), onSuccess: data => { queryClient.setQueryData(queryKey, data); setLink(null); setCancelling(false); toast.success("Invitation cancelled"); } });
  const download = useMutation({
    mutationFn: () => getPartnerAgreementPdf(partner.id),
    onSuccess: file => { const url = URL.createObjectURL(file), a = document.createElement("a"); a.href = url; a.download = `${partner.displayName} agreement.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); },
    onError: () => toast.error("The agreement couldn't be downloaded. Try again."),
  });
  const close = () => { setOpen(false); onSeen?.(); };
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast.success("Link copied"); } catch { toast.error("Couldn't copy the link."); } };
  if (status.isPending) return null;
  if (status.isError) return <p className="kh-error">Onboarding couldn&apos;t be loaded. <button type="button" className="kh-link" onClick={() => status.refetch()}>Try again</button></p>;
  const { invitation, commission } = status.data, state = onboardingState(invitation), done = state.key === "done", fresh = state.key === "new";

  return <section className={`pa-invite is-${state.key}`} aria-label="Online onboarding">
    <span className="pa-state">{done ? <CheckCircleIcon weight="fill" /> : <EnvelopeSimpleIcon weight="fill" />}</span>
    <div><h3>{state.title}</h3><p>{state.text}</p></div>
    <div className="pa-acts">{done ? <button type="button" className="kh-btn" disabled={download.isPending} onClick={() => download.mutate()}><DownloadSimpleIcon weight="bold" />Agreement</button>
      : <>{link && !invitation?.expired && <button type="button" className="kh-btn" onClick={copy}><CopyIcon />Copy link</button>}
        {!fresh && <button type="button" className="kh-btn" onClick={() => { cancel.reset(); setCancelling(!cancelling); }}>Cancel</button>}
        <button type="button" className={`kh-btn ${state.key === "waiting" ? "" : "kh-go"}`} onClick={() => setOpen(true)}>{fresh ? "Invite" : "Send again"}</button></>}</div>
    {cancelling && <div className="pa-cancel"><p>Their link will stop working.</p>{cancel.isError && <p role="alert" className="kh-error">{partnerError(cancel.error, "It wasn't cancelled. Try again.")}</p>}
      <div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setCancelling(false)}>Keep it</button><button type="button" className="kh-btn kh-danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancel invitation</button></div></div>}
    {open && <InviteSheet partner={partner} links={links} commission={commission} previous={invitation} onClose={close} onEdit={() => { close(); onEdit(); }} onGoToLocations={() => { close(); onGoToLocations(); }}
      onSent={data => { setLink(data.link); close(); queryClient.invalidateQueries({ queryKey }); if (data.emailState === "SENT") toast.success(`Invitation emailed to ${partner.primaryContactEmail}`); else toast.error("The email didn't go out. Copy the link and send it yourself."); }} />}
  </section>;
}
PartnerInvite.propTypes = { partner: PropTypes.object.isRequired, links: PropTypes.array, start: PropTypes.bool, onSeen: PropTypes.func, onEdit: PropTypes.func.isRequired, onGoToLocations: PropTypes.func.isRequired };

function InviteSheet({ partner, links, commission, previous, onSent, onClose, onEdit, onGoToLocations }) {
  const terms = useQuery({ queryKey: ["partner-terms"], queryFn: getPartnerTerms });
  const [rate, setRate] = useState(() => previous ? String(Number(previous.ratePercent ?? 0)) : ""), [basis, setBasis] = useState(previous?.basis || "NET_SALES"), [tried, setTried] = useState(false), [editing, setEditing] = useState(false);
  const places = (links || []).filter(link => link.status === "ACTIVE"), problem = commission ? null : commissionProblem(rate), approved = Boolean(terms.data?.signerName);
  const send = useMutation({ gcTime: 0, mutationFn: () => invitePartner(partner.id, commission ? {} : { ratePercent: Number(rate), basis }), onSuccess: onSent });
  if (editing) return <TermsSheet terms={terms.data} onClose={() => setEditing(false)} />;
  return <Dialog open onOpenChange={o => { if (!o && !send.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet mx mx-sheet pa sm:max-w-md" initialFocus={false}>
      <DialogTitle className="kh-title">Invite {partner.displayName}</DialogTitle>
      <form className="pa-form" noValidate onSubmit={e => { e.preventDefault(); setTried(true); if (!problem && places.length && approved && !send.isPending) send.mutate(); }}>
        <dl className="pa-check-list">
          <div><dt>To</dt><dd>{partner.primaryContactName}<small>{partner.primaryContactEmail}<br />{partner.primaryContactPhone}</small></dd><button type="button" className="kh-link" onClick={onEdit}>Edit</button></div>
          <div><dt>For</dt><dd>{places.length ? places.map(link => link.locationName).join(", ") : <span className="pf-bad">No location yet</span>}</dd>{!places.length && <button type="button" className="kh-link" onClick={onGoToLocations}>Assign</button>}</div>
          <div><dt>Agreement</dt><dd>{approved ? <>Signed by {terms.data.signerName}<small>Version {terms.data.version}</small></> : terms.isPending ? "Loading…" : terms.isError ? <span className="pf-bad">Couldn&apos;t be loaded</span> : <span className="pf-bad">{terms.data.version ? "Needs your signature" : "Not ready yet"}</span>}</dd>{terms.isError ? <button type="button" className="kh-link" onClick={() => terms.refetch()}>Try again</button> : terms.isSuccess && <button type="button" className="kh-link" onClick={() => setEditing(true)}>{approved ? "Read or edit" : "Read and sign"}</button>}</div>
          {commission && <div><dt>They earn</dt><dd>{commissionWords(commission.ratePercent, commission.basis)}</dd></div>}
        </dl>
        {!commission && <><label className="pa-rate"><span>Their commission</span><span className="pa-percent"><input type="text" inputMode="decimal" maxLength={6} aria-label="Commission percent" value={rate} onChange={e => setRate(e.target.value)} />%</span></label>
          {tried && problem && <p role="alert" className="pf-bad" style={{ margin: 0 }}>{problem}</p>}
          {Number(rate) > 0 && <div className="pa-basis" role="radiogroup" aria-label="Commission is worked out on">{Object.entries(BASES).map(([key, label]) => <label key={key}><input type="radio" name="basis" checked={basis === key} onChange={() => setBasis(key)} />{label}</label>)}</div>}</>}
        {send.isError && <p role="alert" className="kh-error">{partnerError(send.error, "It wasn't sent. Try again.")}</p>}
        <button type="submit" className="kh-btn kh-go pa-wide" disabled={send.isPending || !places.length || !approved}>{send.isPending ? "Sending…" : "Send invitation"}</button>
        <p className="kh-note">{previous && previous.status !== "COMPLETED" ? "The earlier link stops working. " : ""}{commission ? "" : "The commission starts the day they sign. "}Their link works for 7 days.</p>
      </form>
    </DialogContent>
  </Dialog>;
}
InviteSheet.propTypes = { partner: PropTypes.object.isRequired, links: PropTypes.array, commission: PropTypes.object, previous: PropTypes.object, onSent: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired, onGoToLocations: PropTypes.func.isRequired };

/** The owner's own wording and signature. Nothing goes to a partner until both are saved here. */
function TermsSheet({ terms, onClose }) {
  const queryClient = useQueryClient(), saved = { body: terms?.body || "", signerName: terms?.signerName || "", signerTitle: terms?.signerTitle || "", signature: terms?.signature || "" };
  const [form, setForm] = useState({ ...saved, body: saved.body || PARTNER_TERMS_DRAFT }), [signing, setSigning] = useState(false), [read, setRead] = useState(false), [tried, setTried] = useState(false);
  const change = patch => setForm(current => ({ ...current, ...patch })), changed = Object.keys(saved).some(key => form[key].trim() !== saved[key].trim());
  const missing = !form.signerName.trim() ? "signerName" : !form.signerTitle.trim() ? "signerTitle" : !form.signature ? "signature" : null;
  const approve = useMutation({ mutationFn: () => approvePartnerTerms(form), onSuccess: data => { queryClient.setQueryData(["partner-terms"], data); toast.success("Agreement saved and signed"); onClose(); } });
  const save = () => { setTried(true); if (!missing && read) approve.mutate(); };
  return <Dialog open onOpenChange={o => { if (!o && !approve.isPending) onClose(); }}>
    <DialogContent className={`kh kh-sheet pf mx pa ${signing ? "pa-signing" : "pa-terms"} sm:max-w-2xl`} initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">{signing ? "Sign for Bro & Bro" : "Partner agreement"}</DialogTitle></header>
      {!signing ? <>
        {form.body === PARTNER_TERMS_DRAFT && form.body !== saved.body ? <p className="pa-draft"><b>This is a starting draft, not legal advice.</b> Check the responsibilities, payment time and notice period, and have a lawyer read it.</p>
          : saved.body && saved.body !== PARTNER_TERMS_DRAFT && form.body === saved.body && <p className="pa-draft">There&apos;s a newer draft that covers food operators and each side&apos;s responsibilities. <button type="button" className="kh-link" onClick={() => change({ body: PARTNER_TERMS_DRAFT })}>Use the new draft</button></p>}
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
TermsSheet.propTypes = { terms: PropTypes.object, onClose: PropTypes.func.isRequired };
