import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircleIcon, CopyIcon, DownloadSimpleIcon, EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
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
        {!fresh && <button type="button" className="kh-btn" onClick={() => { cancel.reset(); setCancelling(!cancelling); }}>Cancel it</button>}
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
  const places = (links || []).filter(link => link.status === "ACTIVE"), problem = commission ? null : commissionProblem(rate), approved = Boolean(terms.data?.version);
  const send = useMutation({ gcTime: 0, mutationFn: () => invitePartner(partner.id, commission ? {} : { ratePercent: Number(rate), basis }), onSuccess: onSent });
  if (editing) return <TermsSheet terms={terms.data} onClose={() => setEditing(false)} />;
  return <Dialog open onOpenChange={o => { if (!o && !send.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet mx mx-sheet pa sm:max-w-md" initialFocus={false}>
      <DialogTitle className="kh-title">Invite {partner.displayName}</DialogTitle>
      <form className="pa-form" noValidate onSubmit={e => { e.preventDefault(); setTried(true); if (!problem && places.length && approved && !send.isPending) send.mutate(); }}>
        <dl className="pa-check-list">
          <div><dt>To</dt><dd>{partner.primaryContactName}<small>{partner.primaryContactEmail}<br />{partner.primaryContactPhone}</small></dd><button type="button" className="kh-link" onClick={onEdit}>Edit</button></div>
          <div><dt>For</dt><dd>{places.length ? places.map(link => link.locationName).join(", ") : <span className="pf-bad">No location yet</span>}</dd>{!places.length && <button type="button" className="kh-link" onClick={onGoToLocations}>Assign</button>}</div>
          <div><dt>Terms</dt><dd>{approved ? `Version ${terms.data.version}, approved by you` : terms.isPending ? "Loading…" : terms.isError ? <span className="pf-bad">Couldn&apos;t be loaded</span> : <span className="pf-bad">Not approved yet</span>}</dd>{terms.isError ? <button type="button" className="kh-link" onClick={() => terms.refetch()}>Try again</button> : terms.isSuccess && <button type="button" className="kh-link" onClick={() => setEditing(true)}>{approved ? "Read or edit" : "Read and approve"}</button>}</div>
          {commission && <div><dt>They earn</dt><dd>{commissionWords(commission.ratePercent, commission.basis)}</dd></div>}
        </dl>
        {!commission && <><label className="pa-rate"><span>Their commission</span><span className="pa-percent"><input type="text" inputMode="decimal" maxLength={6} aria-label="Commission percent" value={rate} onChange={e => setRate(e.target.value)} />%</span></label>
          {tried && problem && <p role="alert" className="pf-bad" style={{ margin: 0 }}>{problem}</p>}
          {Number(rate) > 0 && <div className="pa-basis" role="radiogroup" aria-label="Commission is worked out on">{Object.entries(BASES).map(([key, label]) => <label key={key}><input type="radio" name="basis" checked={basis === key} onChange={() => setBasis(key)} />{label}</label>)}</div>}</>}
        {send.isError && <p role="alert" className="kh-error">{partnerError(send.error, "It wasn't sent. Try again.")}</p>}
        <button type="submit" className="kh-btn kh-go pa-wide" disabled={send.isPending || !places.length || !approved}>{send.isPending ? "Sending…" : "Send invitation"}</button>
        <p className="kh-note">{previous && previous.status !== "COMPLETED" ? "The earlier link stops working. " : ""}{commission ? "" : "The commission starts the day they accept. "}Their link works for 7 days.</p>
      </form>
    </DialogContent>
  </Dialog>;
}
InviteSheet.propTypes = { partner: PropTypes.object.isRequired, links: PropTypes.array, commission: PropTypes.object, previous: PropTypes.object, onSent: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired, onGoToLocations: PropTypes.func.isRequired };

/** The owner's own wording. Nothing goes to a partner until it is approved here. */
function TermsSheet({ terms, onClose }) {
  const queryClient = useQueryClient(), saved = terms?.body;
  const [body, setBody] = useState(saved || PARTNER_TERMS_DRAFT), [read, setRead] = useState(false), changed = body.trim() !== (saved || "").trim();
  const approve = useMutation({ mutationFn: () => approvePartnerTerms(body), onSuccess: data => { queryClient.setQueryData(["partner-terms"], data); toast.success("Terms approved"); onClose(); } });
  return <Dialog open onOpenChange={o => { if (!o && !approve.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mx pa pa-terms sm:max-w-2xl" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">Partner terms and conditions</DialogTitle></header>
      {!saved && <p className="pa-draft"><b>This is a starting draft, not legal advice.</b> Check the payment time, notice period and commission rules, and have a lawyer read it.</p>}
      <textarea aria-label="Terms and conditions" value={body} maxLength={30000} onChange={e => setBody(e.target.value)} />
      {approve.isError && <p role="alert" className="iv-alert">{partnerError(approve.error, "The terms weren't saved. Try again.")}</p>}
      <footer className="iv-foot pa-approve">{changed && <label className="pa-check"><input type="checkbox" checked={read} onChange={e => setRead(e.target.checked)} />I&apos;ve read these and want partners to accept them</label>}
        <button type="button" className="kh-btn kh-go" disabled={approve.isPending || (changed && (!read || !body.trim()))} onClick={() => changed ? approve.mutate() : onClose()}>{approve.isPending ? "Saving…" : changed ? "Approve terms" : "Done"}</button></footer>
    </DialogContent>
  </Dialog>;
}
TermsSheet.propTypes = { terms: PropTypes.object, onClose: PropTypes.func.isRequired };
