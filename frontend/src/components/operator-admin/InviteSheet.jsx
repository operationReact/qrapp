import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { CopyList } from "@/components/partner-admin/PartnerInvite";
import { goodEmail } from "@/lib/partnerAdmin";
import { CYCLES, EMPTY_INVITE, inviteError, inviteProblem } from "@/lib/operatorAdmin";
import { inviteOperator, sendOperatorLinkAgain } from "@/services/operator-onboarding-service";

const known = (value, usual) => value == null ? usual : String(Number(value));

/** Everything one invitation needs. Sending again can also correct a wrong email or number. */
export function InviteSheet({ locations, previous, terms, onSign, onSent, onClose }) {
  const [form, setForm] = useState(() => previous ? { ...EMPTY_INVITE, locationId: String(previous.locationId), businessName: previous.businessName || "", contactName: previous.contactName || "", email: previous.email || "", phone: previous.phone || "", settlementCycle: previous.settlementCycle || "WEEKLY", platformCommission: known(previous.platformCommission, "7"), spaceCommission: known(previous.spaceCommission, "10") } : EMPTY_INVITE);
  const [typedCc, setCc] = useState(null), [always, setAlways] = useState(false), [tried, setTried] = useState(false);
  const cc = typedCc ?? [...new Set([...(terms.data?.cc || []), ...(previous?.cc || "").split("\n").filter(Boolean)])];
  const signed = Boolean(terms.data?.signerName), free = locations.filter(place => place.active && place.operatingModel !== "OPERATOR_MANAGED"), badCc = cc.some(email => !goodEmail(email)) || cc.length > 10, problem = inviteProblem(form);
  const change = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const body = () => ({ ...form, locationId: Number(form.locationId), validityDays: Number(form.validityDays), platformCommission: Number(form.platformCommission), spaceCommission: Number(form.spaceCommission), cc, rememberCc: always });
  const send = useMutation({ mutationFn: () => previous ? sendOperatorLinkAgain(previous.id, body()) : inviteOperator(body()), onSuccess: result => onSent(result, form.email.trim()) });
  const submit = event => { event.preventDefault(); setTried(true); if (problem) { document.getElementById(`oa-${problem.field}`)?.focus(); return; } if (!badCc && signed && !send.isPending) send.mutate(); };
  const bad = name => tried && problem?.field === name && <span className="pf-bad" role="alert">{problem.message}</span>;
  const field = (name, label, { full, ...input } = {}) => <label className={`kh-field ${full ? "oa-full" : ""}`}>{label}<input id={`oa-${name}`} type="text" autoComplete="off" value={form[name]} aria-invalid={Boolean(tried && problem?.field === name) || undefined} onChange={event => change(name, event.target.value)} {...input} />{bad(name)}</label>;
  const segments = (name, label, options) => <div className="oa-full" role="group" aria-label={label}><span className="oa-label">{label}</span><div className="oa-seg">{Object.entries(options).map(([key, text]) => <button key={key} type="button" aria-pressed={form[name] === key} onClick={() => change(name, key)}>{text}</button>)}</div></div>;

  return <Dialog open onOpenChange={o => { if (!o && !send.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet pa oa-sheet sm:max-w-lg" initialFocus={false}>
      <header className="pa-invite-head"><DialogTitle className="kh-title">{previous ? "Send again" : "Invite operator"}</DialogTitle><p>One email from onboarding@broandbro.in with their private link</p></header>
      {!signed && terms.isSuccess && <div className="oa-sign"><p>Read and sign the operator agreement first. It goes with every invitation.</p><button type="button" className="kh-btn oa-go" onClick={onSign}>Read and sign</button></div>}
      <form className="oa-form" noValidate onSubmit={submit}>
        <label className="kh-field oa-full">Food court{previous ? <input type="text" readOnly value={previous.locationName} /> : <select id="oa-locationId" value={form.locationId} onChange={event => change("locationId", event.target.value)}><option value="">Choose one</option>{free.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}</select>}{bad("locationId")}{!previous && !free.length && <span className="kh-note">Every food court already has an operator.</span>}</label>
        {field("businessName", "Business name", { full: true, maxLength: 200 })}
        {field("contactName", "Contact person", { maxLength: 160 })}
        {field("phone", "WhatsApp number", { type: "tel", inputMode: "tel", maxLength: 20 })}
        {field("email", "Email address", { full: true, type: "email", inputMode: "email", autoCapitalize: "none", maxLength: 254 })}
        {segments("settlementCycle", "They are paid", CYCLES)}
        <fieldset className="oa-ours oa-full"><legend>Our fees</legend><div>{field("platformCommission", "Platform fee %", { inputMode: "decimal", maxLength: 6 })}{field("spaceCommission", "Revenue share %", { inputMode: "decimal", maxLength: 6 })}</div><p>Only you see these. The operator is told what they receive, not what we take.</p></fieldset>
        <div className="oa-full oa-cc"><span className="oa-label">Copy to</span><CopyList value={cc} onChange={setCc} />{badCc && <span className="pf-bad" role="alert">{cc.length > 10 ? "Copy up to 10 people." : "Check the email in red."}</span>}{cc.length > 0 && <label className="pa-check"><input type="checkbox" checked={always} onChange={event => setAlways(event.target.checked)} />Copy these people every time</label>}</div>
        {segments("validityDays", "Link works for", { 1: "1 day", 3: "3 days", 7: "7 days" })}
        {send.isError && <p role="alert" className="kh-error oa-full">{inviteError(send.error, "It wasn't sent. Try again.")}</p>}
        {previous && <p className="kh-note oa-full">The earlier link stops working. This one has your newest agreement.</p>}
        <div className="iv-duo oa-full"><button type="button" className="kh-btn" disabled={send.isPending} onClick={onClose}>Close</button><button type="submit" className="kh-btn kh-go" disabled={send.isPending || !signed}>{send.isPending ? "Sending…" : "Send invitation"}</button></div>
      </form>
    </DialogContent>
  </Dialog>;
}
InviteSheet.propTypes = { locations: PropTypes.array.isRequired, previous: PropTypes.object, terms: PropTypes.object.isRequired, onSign: PropTypes.func.isRequired, onSent: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
