import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { BUSINESS_TYPES } from "@/lib/operatorOnboarding";
import { CYCLES, inviteError } from "@/lib/operatorAdmin";
import { approveOperator, askOperatorToCorrect } from "@/services/operator-onboarding-service";
import { OperatorBankReview } from "./BankReview";

/** What the operator gave us, their bank account, and the two answers we can give: approve, or ask them to correct something. */
export function ReviewSheet({ row, onSent, onChanged, onClose }) {
  const [checked, setChecked] = useState(false), [asking, setAsking] = useState(!row.online && !row.agreementRequired), [note, setNote] = useState("");
  const paper = row.currentAgreementState === "EXECUTION_RECORDED", [rates, setRates] = useState({ platformCommission: String(row.agreementPlatformCommission ?? row.platformCommission ?? 7), spaceCommission: String(row.agreementSpaceCommission ?? row.spaceCommission ?? 10), settlementCycle: row.agreementSettlementCycle || row.settlementCycle || "WEEKLY", agreementReference: paper ? `BB-AGR-${row.currentAgreementId}` : "" });
  const waiting = row.status === "SUBMITTED", sent = result => onSent(result, row.email);
  const approve = useMutation({ mutationFn: () => approveOperator(row.id, row.online ? { verified: true } : { ...rates, verified: true }), onSuccess: sent });
  const correct = useMutation({ mutationFn: () => askOperatorToCorrect(row.id, note.trim()), onSuccess: sent });
  const facts = [["Food court", row.locationName], ["Business", row.legalName], ["Known as", row.tradeName], ["Type", BUSINESS_TYPES[row.businessType] || row.businessType], ["Address", row.businessAddress], ["FSSAI", row.fssai || "Not given yet"], ["GSTIN", row.gstin || "Not registered"], ["Signed by", row.signerName && `${row.signerName}, ${row.signerTitle}`], ["Agreement", !row.online && row.agreementReference], ["Paid", row.settlementCycle && CYCLES[row.settlementCycle]], ["Our fees", row.platformCommission != null && `${Number(row.platformCommission)}% platform fee, ${Number(row.spaceCommission)}% revenue share`]].filter(([, value]) => value);
  const rate = (name, label) => <label className="kh-field">{label}<input type="text" inputMode="decimal" value={rates[name]} onChange={event => setRates(current => ({ ...current, [name]: event.target.value }))} /></label>;
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet pa oa-sheet sm:max-w-lg" initialFocus={false}>
      <header className="pa-invite-head"><DialogTitle className="kh-title">{waiting ? `Check ${row.legalName}` : row.legalName}</DialogTitle><p>{row.contactName}, {row.phone}</p></header>
      <dl className="pa-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <OperatorBankReview key={row.id} application={row} onChange={onChanged} />
      {waiting && !row.online && <div className="oa-sign"><p>This application came in before online signing. Ask them to sign online, or finish it with a paper agreement.</p><a className="kh-link" href="/admin/agreements">Agreement Management</a></div>}
      {waiting && !row.online && !asking && <div className="oa-form">{rate("platformCommission", "Platform fee %")}{rate("spaceCommission", "Revenue share %")}
        <label className="kh-field">They are paid<select value={rates.settlementCycle} onChange={event => setRates(current => ({ ...current, settlementCycle: event.target.value }))}>{Object.entries(CYCLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="kh-field">Agreement reference<input type="text" maxLength={200} value={rates.agreementReference} onChange={event => setRates(current => ({ ...current, agreementReference: event.target.value }))} /></label></div>}
      {waiting && (asking ? <form className="pa-fix" onSubmit={event => { event.preventDefault(); if (note.trim() && !correct.isPending) correct.mutate(); }}><label>What should they correct?<textarea rows={3} maxLength={1000} placeholder={row.online ? "" : "Please read and sign the agreement online."} value={note} onChange={event => setNote(event.target.value)} /></label><p className="kh-note">They get a new link with everything filled in, and sign again.</p>{correct.isError && <p role="alert" className="kh-error">{inviteError(correct.error, "It wasn't sent. Try again.")}</p>}<div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setAsking(false)}>Not now</button><button type="submit" className="kh-btn kh-go" disabled={!note.trim() || correct.isPending}>{correct.isPending ? "Sending…" : "Email them"}</button></div></form>
        : <>{row.bankVerifiedAt ? <label className="pa-check oa-check"><input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} /><span>I&apos;ve checked the business papers, FSSAI and who signed. {row.locationName} will be run by {row.legalName}.</span></label> : <p className="kh-note">Verify the bank account above. Then you can approve.</p>}
          {approve.isError && <p role="alert" className="kh-error">{inviteError(approve.error, "It wasn't approved. Try again.")}</p>}
          <div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setAsking(true)}>Ask to correct</button><button type="button" className="kh-btn kh-go" disabled={!checked || !row.bankVerifiedAt || approve.isPending || (!row.online && !rates.agreementReference.trim())} onClick={() => approve.mutate()}>{approve.isPending ? "Sending…" : "Approve"}</button></div>
          <p className="kh-note">Approving emails them a link to set their password. The food court becomes theirs to run once they do.</p></>)}
    </DialogContent>
  </Dialog>;
}
ReviewSheet.propTypes = { row: PropTypes.object.isRequired, onSent: PropTypes.func.isRequired, onChanged: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
