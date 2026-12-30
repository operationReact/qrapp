import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, CopyIcon, DownloadSimpleIcon, PaperPlaneTiltIcon, PlusIcon, SignatureIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { TermsSheet } from "@/components/partner-admin/PartnerInvite";
import { OPERATOR_TERMS_DRAFT } from "@/content/operatorTermsDraft";
import { inviteError, linkFor, operatorState, STAGES, stepOf, whatsAppLink } from "@/lib/operatorAdmin";
import { approveOperatorTerms, cancelOperatorInvite, getOperatorAgreementPdf, getOperatorInvites, getOperatorTerms, sendOperatorLinkAgain } from "@/services/operator-onboarding-service";
import { InviteSheet } from "./InviteSheet";
import { ReviewSheet } from "./ReviewSheet";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/mrp-compact.css";
import "@/styles/partner-admin.css";
import "@/styles/signature-pad.css";
import "@/styles/operator-admin.css";

const key = ["admin", "operating-models"], queryKey = [...key, "onboarding"];
const AGREEMENT = { queryKey: ["operator-terms"], draft: OPERATOR_TERMS_DRAFT, save: approveOperatorTerms, title: "Your agreement, for every operator", paper: "Food court operator agreement", other: "operator", check: "Check the examples, payment, cash and notice parts, and have a lawyer and your CA read it.", newer: "There's a newer draft. It is written formally, and covers offers, our exclusive products and the priority of the operator's menu." };
const day = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));

/** Food court operators on their way in: the agreement they sign, who was invited, and what waits for us. */
export function OperatorInvites({ locations, open, onOpen, onClose, onPlace }) {
  const queryClient = useQueryClient(), rows = useQuery({ queryKey, queryFn: getOperatorInvites }), terms = useQuery({ queryKey: AGREEMENT.queryKey, queryFn: getOperatorTerms });
  const [editing, setEditing] = useState(false), [again, setAgain] = useState(null), [reviewing, setReviewing] = useState(null), [links, setLinks] = useState({}), [showOff, setShowOff] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const sent = (result, who) => {
    setLinks(current => ({ ...current, [result.id]: result })); setAgain(null); setReviewing(null); onClose(); refresh();
    if (result.sent) toast.success(`Emailed to ${who}`); else toast.error("The email didn't go out. Copy the link or share it on WhatsApp.");
  };
  const signed = Boolean(terms.data?.signerName), all = rows.data || [], off = all.filter(row => row.status === "REVOKED"), shown = showOff ? all : all.filter(row => row.status !== "REVOKED"), current = all.find(row => row.id === reviewing);

  return <section className="kh pa oa" aria-label="Operator onboarding">
    <div className={`oa-agreement ${signed || !terms.isSuccess ? "" : "is-new"}`}>
      <SignatureIcon weight="fill" aria-hidden="true" />
      <div><h2>Operator agreement</h2><p>{terms.isPending ? "Loading…" : terms.isError ? "It couldn't be loaded." : signed ? `Signed by ${terms.data.signerName}, ${day(terms.data.approvedAt)}` : "Read and sign it once. After that you can invite operators."}</p></div>
      <button type="button" className={`kh-btn ${signed || !terms.isSuccess ? "" : "oa-go"}`} disabled={terms.isPending} onClick={() => terms.isError ? terms.refetch() : setEditing(true)}>{terms.isError ? "Try again" : signed ? "Read or edit" : "Read and sign"}</button>
    </div>
    <div className="oa-head">{off.length > 0 ? <button type="button" className="kh-link" aria-pressed={showOff} onClick={() => setShowOff(!showOff)}>{showOff ? "Hide cancelled" : `Show cancelled (${off.length})`}</button> : <h2>Invitations</h2>}{shown.length > 0 && <button type="button" className="fco-btn" data-go onClick={onOpen}><PlusIcon weight="bold" aria-hidden="true" />Invite operator</button>}</div>
    {rows.isPending ? <p role="status" className="kh-note">Loading…</p> : rows.isError ? <p role="alert" className="kh-error">Invitations couldn&apos;t be loaded. <button type="button" className="kh-link" onClick={() => rows.refetch()}>Try again</button></p>
      : !shown.length ? <div className="oa-empty"><b>No invitations yet</b><p>Send one link. The operator reads the agreement, adds business and bank details, and signs with a WhatsApp code.</p><button type="button" className="kh-btn oa-go" onClick={onOpen}><PaperPlaneTiltIcon weight="fill" />Invite operator</button></div>
        : <ul className="oa-cards">{shown.map(row => <Card key={row.id} row={row} link={links[row.id]} onSent={sent} onAgain={() => setAgain(row)} onReview={() => setReviewing(row.id)} onChanged={refresh} />)}</ul>}
    {(open || again) && <InviteSheet key={again?.id || "new"} locations={locations} invites={all} previous={again} onAgain={setAgain} onPlace={onPlace} terms={terms} onSign={() => setEditing(true)} onSent={sent} onClose={() => { setAgain(null); onClose(); }} />}
    {current && <ReviewSheet row={current} onSent={sent} onChanged={refresh} onClose={() => setReviewing(null)} />}
    {editing && terms.isSuccess && <TermsSheet agreement={AGREEMENT} terms={terms.data} paid onClose={() => setEditing(false)} />}
  </section>;
}
OperatorInvites.propTypes = { locations: PropTypes.array.isRequired, open: PropTypes.bool, onOpen: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired, onPlace: PropTypes.func.isRequired };

function Card({ row, link, onSent, onAgain, onReview, onChanged }) {
  const [cancelling, setCancelling] = useState(false), state = operatorState(row), at = stepOf(state.stage), who = row.legalName || row.businessName, url = link && linkFor(link.token, link.activation);
  const invited = ["INVITED", "CHANGES_REQUIRED"].includes(row.status), approved = row.status === "APPROVED";
  const resend = useMutation({ mutationFn: () => sendOperatorLinkAgain(row.id), onSuccess: result => onSent(result, row.email), onError: error => toast.error(inviteError(error, "It wasn't sent. Try again.")) });
  const cancel = useMutation({ mutationFn: () => cancelOperatorInvite(row.id), onSuccess: () => { setCancelling(false); toast.success("Cancelled"); onChanged(); } });
  const pdf = useMutation({ mutationFn: () => getOperatorAgreementPdf(row.id), onSuccess: file => { const at = URL.createObjectURL(file), a = document.createElement("a"); a.href = at; a.download = `${who} agreement.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(at), 10000); }, onError: () => toast.error("The agreement couldn't be downloaded. Try again.") });
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast.success("Link copied"); } catch { toast.error("Couldn't copy the link."); } };
  return <li data-stage={state.stage} className={state.ours ? "is-ours" : ""}>
    <div className="oa-top"><div><b>{who}</b><span>{row.locationName}</span></div><span className="pa-stage">{state.label}</span></div>
    <p className="oa-text">{state.text}</p>
    {at >= 0 && <ol className="pa-line" aria-label={`Step ${at + 1} of 5, ${state.label}`}>{Object.keys(STAGES).map((name, n) => <li key={name}><i className={n <= at ? "on" : ""} /></li>)}</ol>}
    <p className="oa-who">{row.contactName}, <a href={`tel:${row.phone}`}>{row.phone}</a><br />{row.email}</p>
    {!["REVOKED"].includes(row.status) && <div className="oa-acts">
      {row.status === "SUBMITTED" && <button type="button" className="kh-btn oa-go" onClick={onReview}><CheckIcon weight="bold" />Check and approve</button>}
      {invited && <button type="button" className={`kh-btn ${state.ours ? "oa-go" : ""}`} onClick={onAgain}><PaperPlaneTiltIcon weight="fill" />Send again</button>}
      {approved && <button type="button" className={`kh-btn ${state.ours ? "oa-go" : ""}`} disabled={resend.isPending} onClick={() => resend.mutate()}><PaperPlaneTiltIcon weight="fill" />{resend.isPending ? "Sending…" : "Send password link again"}</button>}
      {url && (invited || approved) && <><button type="button" className="kh-btn" onClick={copy}><CopyIcon weight="bold" />Copy link</button><a className="kh-btn" target="_blank" rel="noopener noreferrer" href={whatsAppLink(row.phone, `${link.activation ? "You're approved. Set your Bro & Bro password here" : `Run the food court at ${row.locationName} with Bro & Bro. Read and sign the agreement here`}: ${url}`)}><WhatsappLogoIcon weight="fill" />WhatsApp</a></>}
      {["APPROVED", "ACTIVE"].includes(row.status) && <button type="button" className="kh-btn" onClick={onReview}>Details and bank</button>}
      {row.signedAt && <button type="button" className="kh-btn" disabled={pdf.isPending} onClick={() => pdf.mutate()}><DownloadSimpleIcon weight="bold" />Agreement</button>}
      {row.status !== "ACTIVE" && <button type="button" className="kh-link" aria-expanded={cancelling} onClick={() => { cancel.reset(); setCancelling(!cancelling); }}>Cancel invitation</button>}
    </div>}
    {cancelling && <div className="oa-cancel"><p>Their link will stop working and {who} won&apos;t be able to continue.</p>{cancel.isError && <p role="alert" className="kh-error">{inviteError(cancel.error, "It wasn't cancelled. Try again.")}</p>}<div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setCancelling(false)}>Keep it</button><button type="button" className="kh-btn kh-danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancel it</button></div></div>}
  </li>;
}
Card.propTypes = { row: PropTypes.object.isRequired, link: PropTypes.object, onSent: PropTypes.func.isRequired, onAgain: PropTypes.func.isRequired, onReview: PropTypes.func.isRequired, onChanged: PropTypes.func.isRequired };

