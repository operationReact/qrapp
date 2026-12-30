import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { CaretDownIcon } from "@phosphor-icons/react";
import { Choice, Field, Sheet } from "@/components/exclusive/Parts";
import { CopyList } from "@/components/partner-admin/PartnerInvite";
import { goodEmail } from "@/lib/partnerAdmin";
import { CYCLES, EMPTY_INVITE, inviteError, inviteProblem } from "@/lib/operatorAdmin";
import { invitePlaces } from "@/lib/operatorWorkspace";
import { inviteOperator, sendOperatorLinkAgain } from "@/services/operator-onboarding-service";

const DAYS = [["1", "1 day"], ["3", "3 days"], ["7", "7 days"]];

/** Everything one invitation needs. Sending again can also correct a wrong email or number. */
export function InviteSheet({ locations, invites, previous, terms, onSign, onAgain, onPlace, onSent, onClose }) {
  const [form, setForm] = useState(() => previous ? { ...EMPTY_INVITE, locationId: String(previous.locationId), businessName: previous.businessName || "", contactName: previous.contactName || "", email: previous.email || "", phone: previous.phone || "", settlementCycle: previous.settlementCycle || "WEEKLY" } : EMPTY_INVITE);
  const [typedCc, setCc] = useState(null), [always, setAlways] = useState(false), [tried, setTried] = useState(false);
  const cc = typedCc ?? [...new Set([...(terms.data?.cc || []), ...(previous?.cc || "").split("\n").filter(Boolean)])];
  const signed = Boolean(terms.data?.signerName), places = invitePlaces(locations, invites), off = locations.filter(place => !place.active), badCc = cc.some(email => !goodEmail(email)) || cc.length > 10, problem = inviteProblem(form);
  const change = (key, value) => setForm(current => ({ ...current, [key]: value })), wrong = name => tried && problem?.field === name ? problem.message : undefined;
  const body = () => ({ ...form, locationId: Number(form.locationId), validityDays: Number(form.validityDays), cc, rememberCc: always });
  const send = useMutation({ mutationFn: () => previous ? sendOperatorLinkAgain(previous.id, body()) : inviteOperator(body()), onSuccess: result => onSent(result, form.email.trim()) });
  const submit = event => { event.preventDefault(); setTried(true); if (problem) { document.getElementById(`oa-${problem.field}`)?.focus(); return; } if (!badCc && signed && !send.isPending) send.mutate(); };
  const field = (name, label, input) => <Field id={`oa-${name}`} label={label} value={form[name]} error={wrong(name)} onChange={event => change(name, event.target.value)} {...input} />;

  return <Sheet title={previous ? "Send again" : "Invite operator"} note={previous ? `For ${previous.locationName}. The earlier link stops working.` : "They get one email with a private link to read, fill in and sign."} onClose={onClose} busy={send.isPending}>
    <form noValidate onSubmit={submit}><div className="xm-body">
      {!signed && terms.isSuccess && <div className="oa-sign"><p>Read and sign the operator agreement first. It goes with every invitation.</p><button type="button" className="fco-btn" data-go onClick={onSign}>Read and sign</button></div>}
      {!previous && <fieldset className="fco-pick"><legend>Food court</legend>{places.map(({ place, free, why, text, invite }) => <div key={place.id} data-taken={!free || undefined}>
        <label><input id={form.locationId === String(place.id) || (!form.locationId && free && place === places[0].place) ? "oa-locationId" : undefined} type="radio" name="food-court" value={place.id} disabled={!free} checked={form.locationId === String(place.id)} onChange={() => change("locationId", String(place.id))} /><span><b>{place.name}</b><small>{text}</small></span></label>
        {why === "operator" && <button type="button" className="xm-link" aria-label={`Change who runs ${place.name}`} onClick={() => onPlace(place.id)}>Change</button>}{why === "invite" && (["INVITED", "CHANGES_REQUIRED"].includes(invite.status) ? <button type="button" className="xm-link" aria-label={`Send ${text.replace(" is already invited", "'s invitation")} again`} onClick={() => onAgain(invite)}>Send again</button> : <button type="button" className="xm-link" onClick={onClose}>See it</button>)}</div>)}
        {off.length > 0 && <p className="xm-soft">Turned off: {off.map(place => place.name).join(", ")}</p>}{!places.some(row => row.free) && <p className="fco-warn">No food court is free right now. Change who runs one, or send an open invitation again.</p>}{wrong("locationId") && <p role="alert" className="xm-wrong">{wrong("locationId")}</p>}</fieldset>}
      {field("businessName", "Business name", { maxLength: 200 })}
      <div className="xm-grid">{field("contactName", "Contact person", { maxLength: 160 })}{field("phone", "WhatsApp number", { type: "tel", inputMode: "tel", maxLength: 20 })}</div>
      {field("email", "Email address", { type: "email", inputMode: "email", autoCapitalize: "none", maxLength: 254 })}
      <div className="xm-field"><span>They are paid</span><Choice label="They are paid" value={form.settlementCycle} options={Object.entries(CYCLES)} onChange={value => change("settlementCycle", value)} /></div>
      <details className="xm-more fco-card" open={badCc || undefined}><summary><span>Copies and link time<small>{cc.length ? `Copy to ${cc.length}` : "No copies"}, works for {DAYS.find(([key]) => key === form.validityDays)[1]}</small></span><CaretDownIcon weight="bold" aria-hidden="true" /></summary><div className="fco-stack">
        <div className="xm-field"><span>Link works for</span><Choice label="Link works for" value={form.validityDays} options={DAYS} onChange={value => change("validityDays", value)} /></div>
        <div className="kh pa fco-cc"><span>Copy to</span><CopyList value={cc} onChange={setCc} />{badCc && <span className="xm-wrong" role="alert">{cc.length > 10 ? "Copy up to 10 people." : "Check the email in red."}</span>}{cc.length > 0 && <label className="pa-check"><input type="checkbox" checked={always} onChange={event => setAlways(event.target.checked)} />Copy these people every time</label>}</div></div></details>
      {send.isError && <p role="alert" className="xm-wrong">{inviteError(send.error, "It wasn't sent. Try again.")}</p>}</div>
      <footer><button type="submit" data-go disabled={send.isPending || !signed || badCc}>{send.isPending ? "Sending…" : "Send invitation"}</button></footer></form></Sheet>;
}
const action = PropTypes.func.isRequired;
InviteSheet.propTypes = { locations: PropTypes.array.isRequired, invites: PropTypes.array.isRequired, previous: PropTypes.object, terms: PropTypes.object.isRequired, onSign: action, onAgain: action, onPlace: action, onSent: action, onClose: action };
