import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, FileTextIcon, PlusIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { BUSINESS_TYPES } from "@/lib/operatorOnboarding";
import { EMPTY_INVITE, inviteError, inviteProblem } from "@/lib/operatorAdmin";
import { outdated } from "@/lib/operatorAdmin";
import { freePlaces, handOver, kindOf, openInvite, removal, runnerOf, workspaceError } from "@/lib/operatorWorkspace";
import { goodEmail } from "@/lib/partnerAdmin";
import { addAccount, editOperator, OPERATORS_KEY, ratesOptions, registerOperator, removeOperator, saveFoodCourt, saveRates } from "@/services/operating-model-service";
import { approveOperator, askOperatorToCorrect, cancelOperatorInvite, getOperatorBank, inviteOperator, saveOperatorBank, sendOperatorLinkAgain, verifyOperatorBank } from "@/services/operator-onboarding-service";
import { Check, Chips, Effects, Field, Go, Picks, Ready, Sheet } from "./Parts";

const digits = value => value.replace(/[^\d.]/g, ""), action = PropTypes.func.isRequired, one = PropTypes.object.isRequired;
export const Wrong = ({ change, say = workspaceError, text }) => change.isError && <p role="alert" className="fco-wrong">{say(change.error, text)}</p>;
Wrong.propTypes = { change: one, say: PropTypes.func, text: PropTypes.string.isRequired };
/** Saves, reads everything about operators again, says so and closes. */
export function useSave(run, { said, after, onClose }) {
  const client = useQueryClient();
  return useMutation({ mutationFn: run, onSuccess: async result => { for (const queryKey of [OPERATORS_KEY, ["item-pricing"]]) client.invalidateQueries({ queryKey }); if (said) toast.success(typeof said === "function" ? said(result) : said); onClose(); after?.(result); } });
}
const give = (place, to) => saveFoodCourt(place.id, { operatingModel: to === "ours" ? "SELF_OPERATED" : "OPERATOR_MANAGED", operatorId: to === "ours" ? null : to, settlementCycle: to === "ours" ? null : "DAILY", expectedRevisionId: place.revisionId ?? null });

/** Who runs one food court. Unlinking gives it back to Bro & Bro, the default operator. */
export function CourtSheet({ place, pick: first, people, all, onInvite, onClose }) {
  const invite = openInvite(place, all.invites), now = runnerOf(place), [pick, setPick] = useState(first ?? now), old = all.operators.find(row => row.id === now), next = all.operators.find(row => row.id === pick), changed = pick !== null && pick !== now;
  const save = useSave(() => give(place, pick), { said: pick === "ours" ? "Bro & Bro is the operator now" : `${next?.legalName} runs it now`, onClose });
  return <Sheet title={place.name} note={place.active ? "Who runs this food court" : "Turned off now. You can still choose who will run it."} onClose={onClose} busy={save.isPending} onSubmit={() => changed && save.mutate()} footer={<Go disabled={!changed} pending={save.isPending}>{pick === "ours" && old ? `Unlink ${old.legalName}` : "Save"}</Go>}>
    <Picks label="Who runs it" value={pick} onChange={setPick} options={people.filter(row => row.group === "live").map(row => ({ id: row.id, name: row.name, text: [row.isDefault && "Default operator", row.id === now && "runs it now"].filter(Boolean).join(", ").replace(/^r/, "R") || row.where }))} />
    {invite && pick === now && <p className="fco-note"><b>{invite.legalName || invite.businessName} is joining</b>They become the operator here once they finish and set their password. Until then it stays as it is.</p>}
    {place.active && !old && !invite && <button type="button" className="fco-link" onClick={() => onInvite(place)}>Invite someone new</button>}
    {changed && <Effects rows={handOver(place, pick, all)} />}<Wrong change={save} text="It wasn't saved. Try again." /></Sheet>;
}
CourtSheet.propTypes = { place: one, pick: PropTypes.any, people: PropTypes.array.isRequired, all: one, onInvite: action, onClose: action };

/** One more food court for an operator who is already with us. */
export function LinkSheet({ person, all, onClose }) {
  const [pick, setPick] = useState(null), place = all.places.find(row => row.id === pick), free = all.places.filter(row => runnerOf(row) !== person.id);
  const say = row => { const invite = openInvite(row, all.invites), kind = kindOf(row); return kind === "off" ? "Turned off" : invite ? `${invite.legalName || invite.businessName} is joining` : `Run by ${kind === "operator" ? row.operatorName : "Bro & Bro"}`; };
  const save = useSave(() => give(place, person.id), { said: `Linked to ${person.name}`, onClose });
  return <Sheet title="Link a food court" note={`For ${person.name}`} onClose={onClose} busy={save.isPending} onSubmit={() => place && save.mutate()} footer={<Go disabled={!place} pending={save.isPending}>Link food court</Go>}>
    {free.length ? <Picks label="Food court" value={pick} onChange={setPick} options={free.map(row => ({ id: row.id, name: row.name, text: say(row) }))} /> : <p className="fco-soft">They already run every food court.</p>}
    {place && <Effects rows={handOver(place, person.id, all)} />}<Wrong change={save} text="It wasn't linked. Try again." /></Sheet>;
}
LinkSheet.propTypes = { person: one, all: one, onClose: action };

export function RemoveSheet({ person, people, all, owed, onDone, onClose }) {
  const [next, setNext] = useState({}), [sure, setSure] = useState(false), others = people.filter(row => row.group === "live" && row.id !== person.id), ready = sure && person.courts.every(place => next[place.id] !== undefined);
  const save = useSave(() => removeOperator(person.id, person.courts.map(place => ({ locationId: place.id, operatorId: next[place.id] === "ours" ? null : next[place.id] }))), { said: result => `${person.name} ${result.deleted ? "deleted" : "removed"}`, after: onDone, onClose });
  return <Sheet title={`Remove ${person.name}`} onClose={onClose} busy={save.isPending} onSubmit={() => ready && save.mutate()} footer={<Go disabled={!ready} pending={save.isPending}>{person.hasRecords ? "Remove operator" : "Delete completely"}</Go>}>
    {person.courts.map(place => <div key={place.id} className="fco-picks"><b>Who runs {place.name} next?</b><Picks label={`Who runs ${place.name} next`} value={next[place.id]} onChange={id => setNext(old => ({ ...old, [place.id]: id }))} options={others.map(row => ({ id: row.id, name: row.name }))} /></div>)}
    <Effects title="" rows={[...removal(person, owed), ...person.courts.filter(place => openInvite(place, all.invites)).map(place => `The open invitation for ${place.name} is cancelled.`)]} />
    <Check checked={sure} onChange={setSure}>{person.hasRecords ? `Yes, remove ${person.name}` : `Yes, delete ${person.name} for good`}</Check><Wrong change={save} text="Nothing was removed. Try again." /></Sheet>;
}
RemoveSheet.propTypes = { person: one, people: PropTypes.array.isRequired, all: one, owed: PropTypes.number.isRequired, onDone: action, onClose: action };

const list = text => [...new Set(text.split(/[\s,;]+/).map(email => email.trim()).filter(Boolean))];
/** A new invitation, or a correction to one that is out: the earlier link then stops working. */
export function InviteSheet({ all, terms, place, previous, onSign, onMade, onClose }) {
  const [form, setForm] = useState(() => previous ? { ...EMPTY_INVITE, locationId: previous.locationId, businessName: previous.businessName || "", contactName: previous.contactName || "", email: previous.email || "", phone: previous.phone || "" } : { ...EMPTY_INVITE, locationId: place?.id ?? "" });
  const [more, setMore] = useState(false), [typed, setTyped] = useState(null), [always, setAlways] = useState(false), [tried, setTried] = useState(false), [drawing, setDrawing] = useState(null), usual = [...(terms.data?.cc || []), ...(previous?.cc || "").split("\n")].filter(Boolean), cc = list(typed ?? usual.join(", "));
  const free = freePlaces(all.places, all.invites), signed = Boolean(terms.data?.signerName), badCc = cc.length > 10 ? "Copy up to 10 people." : cc.some(email => !goodEmail(email)) ? "Check these emails." : "", problem = inviteProblem({ ...form, locationId: String(form.locationId) }), change = (key, value) => setForm(old => ({ ...old, [key]: value }));
  const body = () => ({ ...form, locationId: Number(form.locationId), validityDays: Number(form.validityDays), cc, rememberCc: always });
  const send = useSave(() => previous ? sendOperatorLinkAgain(previous.id, body(), setDrawing) : inviteOperator(body(), setDrawing), { after: made => { if (made.sent) toast.success(`Invitation sent to ${form.email.trim()}`); else toast.error("The email didn't go out. Copy the link or share it on WhatsApp."); onMade(made); }, onClose });
  const field = (key, label, extra) => <Field label={label} value={form[key]} error={tried && problem?.field === key ? problem.message : undefined} onChange={event => change(key, event.target.value)} {...extra} />, filled = form.locationId && [form.businessName, form.contactName, form.phone, form.email].every(value => value.trim());
  return <Sheet title={previous ? "Correct and send again" : "Invite operator"} note={previous ? `For ${previous.locationName}. The earlier link stops working.` : "They sign online with one private link"} onClose={onClose} busy={send.isPending} onSubmit={() => { setTried(true); if (badCc) setMore(true); else if (!problem && signed) send.mutate(); }} footer={<Go disabled={!signed || !filled} pending={send.isPending} wait={drawing === null ? undefined : `Drawing their animation, ${drawing}%`}>Send invitation</Go>}>
    {signed && outdated(terms.data) && <div className="fco-note"><b>Your signed agreement is the earlier wording</b>The new one has realistic examples and asks operators for realistic costs. <button type="button" className="fco-link" onClick={onSign}>Read and sign the new one</button></div>}
    {!signed && terms.isSuccess && <div className="fco-note"><b>Sign the operator agreement first</b>It goes with every invitation. <button type="button" className="fco-link" onClick={onSign}>Read and sign</button></div>}
    {!previous && <div className="fco-picks"><b>Food court</b>{free.length ? <Picks label="Food court" value={form.locationId} onChange={id => change("locationId", id)} options={free.map(row => ({ id: row.id, name: row.name, text: "Run by Bro & Bro now" }))} /> : <p className="fco-note"><b>No food court is free</b>Unlink one, or cancel an open invitation.</p>}</div>}
    {field("businessName", "Business name", { maxLength: 200 })}{field("contactName", "Contact person", { maxLength: 160 })}{field("phone", "WhatsApp number", { type: "tel", inputMode: "tel", maxLength: 20, placeholder: "10 digits" })}{field("email", "Email address", { type: "email", inputMode: "email", autoCapitalize: "none", maxLength: 254 })}
    <button type="button" className="fco-link" aria-expanded={more} onClick={() => setMore(!more)}>Link time and copies</button>
    {more && <><Chips label="Link works for" value={form.validityDays} onChange={value => change("validityDays", value)} options={[["1", "1 day"], ["3", "3 days"], ["7", "7 days"]]} /><Field label="Copy to" placeholder="Emails, separated by commas" autoCapitalize="none" value={typed ?? usual.join(", ")} error={badCc || undefined} onChange={event => setTyped(event.target.value)} />{cc.length > 0 && <Check checked={always} onChange={setAlways}>Copy these people every time</Check>}</>}
    <Wrong change={send} say={inviteError} text="It wasn't sent. Try again." /></Sheet>;
}
InviteSheet.propTypes = { all: one, terms: one, place: PropTypes.object, previous: PropTypes.object, onSign: action, onMade: action, onClose: action };

const Facts = ({ row, number, extra = [] }) => <dl className="fco-card fco-facts">{[["Food court", row.locationName], ["Business", row.legalName], ["Known as", row.tradeName], ["Type", BUSINESS_TYPES[row.businessType] || row.businessType], ["Address", row.businessAddress], ["FSSAI", row.fssai || "Not given yet"], ["GSTIN", row.gstin || "Not registered"], ["Bank", row.bankLast4 ? `${row.accountHolder}, ${row.bankName}, ending ${row.bankLast4}, ${row.ifsc}` : "Missing"], ["Account number", row.bankLast4 && (number || "Hidden")], ["Signed by", row.signerName && [row.signerName, row.signerTitle].filter(Boolean).join(", ")], ...extra].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
Facts.propTypes = { row: one, number: PropTypes.string, extra: PropTypes.array };
/** An account number, shown only when asked for. */
export function useNumber(id) {
  const [number, setNumber] = useState(""), read = useMutation({ mutationFn: () => getOperatorBank(id), onSuccess: bank => setNumber(bank.accountNumber), onError: error => toast.error(inviteError(error, "It couldn't be shown. Try again.")) });
  return { number, button: <button type="button" className="fco-btn" disabled={read.isPending} onClick={() => number ? setNumber("") : read.mutate()}>{read.isPending ? "Wait…" : number ? "Hide account number" : "Show account number"}</button> };
}

/** What a new operator gave us, and the two answers: approve, or ask them to correct something. */
export function ReviewSheet({ row, onFix, onBank, onMade, onClose }) {
  const [bank, setBank] = useState(Boolean(row.bankVerifiedAt)), [papers, setPapers] = useState(false), { number, button } = useNumber(row.id), paper = row.currentAgreementState === "EXECUTION_RECORDED", can = row.online || paper;
  const approve = useSave(async () => { if (!row.bankVerifiedAt) await verifyOperatorBank(row.id); return approveOperator(row.id, row.online ? { verified: true } : { verified: true, platformCommission: String(row.agreementPlatformCommission), spaceCommission: String(row.agreementSpaceCommission), settlementCycle: row.agreementSettlementCycle, agreementReference: `BB-AGR-${row.currentAgreementId}` }); }, { said: made => made.sent ? "Approved. They set a password next" : "Approved, but the email didn't go out. Share the link yourself", after: onMade, onClose });
  return <Sheet title={`Check ${row.legalName || row.businessName}`} onClose={onClose} busy={approve.isPending} onSubmit={() => bank && papers && can && approve.mutate()} footer={<Go disabled={!bank || !papers || !can || !row.bankLast4} pending={approve.isPending}>Approve</Go>}>
    {!can && <p className="fco-note"><b>Applied before online signing</b>Ask them to correct it, and they sign online. Or record a paper agreement in Agreement Management.</p>}
    <Facts row={row} number={number} />{row.bankLast4 ? button : <button type="button" className="fco-btn" onClick={onBank}>Add bank account</button>}
    <Check checked={bank} onChange={setBank}>The bank account is theirs</Check><Check checked={papers} onChange={setPapers}>I checked the papers, FSSAI and who signed</Check>
    <button type="button" className="fco-btn" data-plain onClick={onFix}>Ask them to correct something</button><Wrong change={approve} say={inviteError} text="It wasn't approved. Try again." /></Sheet>;
}
ReviewSheet.propTypes = { row: one, onFix: action, onBank: action, onMade: action, onClose: action };

export function DetailsSheet({ person, onBank, onClose }) {
  const row = person.papers, { number, button } = useNumber(row?.id), [theirs, setTheirs] = useState(false), verify = useSave(() => verifyOperatorBank(row.id), { said: "Bank account verified", onClose }), waits = row?.bankLast4 && !row.bankVerifiedAt;
  if (!row) return <Sheet title="Business and bank" onClose={onClose}><p className="fco-note"><b>{person.name} was added by hand</b>Their papers and bank account aren&apos;t in the app. To pay them from here, invite them so that they sign online and add their bank account.</p></Sheet>;
  return <Sheet title="Business and bank" onClose={onClose} busy={verify.isPending} onSubmit={() => theirs && verify.mutate()} footer={waits && <Go disabled={!theirs} pending={verify.isPending}>Verify bank account</Go>}>
    <Facts row={{ ...row, locationName: person.courts.map(place => place.name).join(", ") || row.locationName }} number={number} />{waits && <><p className="fco-note"><b>Not verified yet</b>They can&apos;t be paid until it is.</p><Check checked={theirs} onChange={setTheirs}>The bank account is theirs</Check></>}
    {row.bankLast4 && button}<button type="button" className="fco-btn" data-plain onClick={onBank}>{row.bankLast4 ? "Replace bank account" : "Add bank account"}</button><Wrong change={verify} say={inviteError} text="It wasn't verified. Try again." /></Sheet>;
}
DetailsSheet.propTypes = { person: one, onBank: action, onClose: action };

/** The small forms: one list of fields each. */
function Form({ title, note, fields, start, button, save, said, say, after, ready = () => true, children, onClose }) {
  const [form, setForm] = useState(() => Object.fromEntries(fields.map(([key]) => [key, start?.[key] || ""]))), sending = useSave(() => save(form), { said: said && (() => said(form)), after, onClose }), full = fields.every(([key, , extra]) => extra?.optional || form[key].trim()) && ready(form);
  return <Sheet title={title} note={note} onClose={onClose} busy={sending.isPending} onSubmit={() => full && sending.mutate()} footer={<Go disabled={!full} pending={sending.isPending}>{button}</Go>}>{children}
    {fields.map(([key, label, { optional, ...extra } = {}]) => <Field key={key} label={label} value={form[key]} onChange={event => setForm(old => ({ ...old, [key]: event.target.value }))} {...extra} placeholder={extra.placeholder || (optional ? "Can be added later" : undefined)} />)}<Wrong change={sending} say={say} text="It wasn't saved. Try again." /></Sheet>;
}
Form.propTypes = { title: PropTypes.string.isRequired, note: PropTypes.string, fields: PropTypes.array.isRequired, start: PropTypes.object, button: PropTypes.string.isRequired, save: action, said: PropTypes.func, say: PropTypes.func, after: PropTypes.func, ready: PropTypes.func, children: PropTypes.node, onClose: action };
const PHONE = { type: "tel", inputMode: "tel", maxLength: 40, placeholder: "10 digits" };

export function LoginSheet({ person, onClose }) {
  const [role, setRole] = useState("OPERATOR_ADMIN");
  return <Form title="Add login" note={`For ${person.name}`} fields={[["name", "Name", { maxLength: 160 }], ["phone", "WhatsApp number", PHONE], ["password", "Temporary password", { type: "password", autoComplete: "new-password", minLength: 12, maxLength: 72, placeholder: "At least 12 characters", hint: "They change it when they first sign in" }]]} ready={form => form.password.length >= 12} button="Add login" save={form => addAccount(person.id, { ...form, role })} said={form => `${form.name.trim()} can sign in now`} onClose={onClose}>
    <Chips label="What they can do" value={role} onChange={setRole} options={[["OPERATOR_ADMIN", "Operator admin"], ["OPERATOR_STAFF", "Staff"]]} /></Form>;
}
const person = one; LoginSheet.propTypes = { person, onClose: action };
const DETAILS = [["legalName", "Business name", { maxLength: 200 }], ["contactName", "Contact person", { maxLength: 160 }], ["contactPhone", "WhatsApp number", { ...PHONE, placeholder: "" }]];
export const EditSheet = ({ person, onClose }) => <Form title="Edit details" fields={DETAILS} start={{ legalName: person.name, contactName: person.contact, contactPhone: person.phone }} button="Save" save={form => editOperator(person.id, form)} said={() => "Saved"} onClose={onClose} />;
EditSheet.propTypes = { person, onClose: action };
export const HandSheet = ({ onDone, onClose }) => <Form title="Add an operator by hand" note="Only for a business you have already checked" fields={[["legalName", "Legal business name", { maxLength: 200 }], ["contactName", "Contact person", { maxLength: 160, optional: true }], ["contactPhone", "Phone", { ...PHONE, placeholder: "", optional: true }]]} button="Add operator" save={registerOperator} said={form => `${form.legalName.trim()} added. Now link a food court`} after={made => onDone(made.id)} onClose={onClose} />;
HandSheet.propTypes = { onDone: action, onClose: action };
export const FixSheet = ({ row, onMade, onClose }) => <Form title="Ask to correct" note="They get a new link with everything filled in, and sign again" fields={[["note", "What should they correct?", { maxLength: 1000, placeholder: "For example, the FSSAI number" }]]} button="Email them" save={form => askOperatorToCorrect(row.id, form.note.trim())} say={inviteError} said={() => "Sent. They sign again after correcting"} after={onMade} onClose={onClose} />;
FixSheet.propTypes = { row: one, onMade: action, onClose: action };
export const BankSheet = ({ row, onClose }) => <Form title={row.bankLast4 ? "Replace bank account" : "Add bank account"} fields={[["accountHolder", "Account holder", { maxLength: 160 }], ["bankName", "Bank name", { maxLength: 160 }], ["accountNumber", "Account number", { inputMode: "numeric", maxLength: 34 }], ["confirmAccountNumber", "Account number again", { inputMode: "numeric", maxLength: 34 }], ["ifsc", "IFSC", { maxLength: 11, autoCapitalize: "characters" }]]} ready={form => form.accountNumber.trim() === form.confirmAccountNumber.trim()} button="Save bank account" save={form => saveOperatorBank(row.id, { ...form, ifsc: form.ifsc.trim().toUpperCase() })} say={inviteError} said={() => "Saved. Verify it before the next payout"} onClose={onClose} />;
BankSheet.propTypes = { row: one, onClose: action };

export function CancelSheet({ person, onDone, onClose }) {
  const cancel = useSave(() => cancelOperatorInvite(person.invite.id), { said: "Invitation cancelled", after: onDone, onClose });
  return <Sheet title="Cancel this invitation?" onClose={onClose} busy={cancel.isPending} onSubmit={() => cancel.mutate()} footer={<Go pending={cancel.isPending}>Cancel invitation</Go>}><p>{person.name}&apos;s link stops working. You can invite them again later.</p><Wrong change={cancel} say={inviteError} text="It wasn't cancelled. Try again." /></Sheet>;
}
CancelSheet.propTypes = { person, onDone: action, onClose: action };

const percent = value => `${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`, MARGIN = [["platformFee", "Platform fee"], ["revenueShare", "Revenue share"]], RATES = [["gatewayFee", "Gateway fee", 20], ["gatewayTax", "GST on gateway fee", 100], ["commissionTax", "GST on our margin", 100]];
export function SettingsSheet({ terms, onGo, onClose }) {
  const rates = useQuery(ratesOptions()), margin = rates.data && percent(Number(rates.data.platformFee) + Number(rates.data.revenueShare));
  const row = (key, Icon, name, text) => <button type="button" className="fco-row" onClick={() => onGo(key)}><Icon className="fco-mark" weight="bold" aria-hidden="true" /><span><b>{name}</b><small>{text}</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button>;
  return <Sheet title="Agreement and charges" onClose={onClose}><div className="fco-card">{row("agreement", FileTextIcon, "Operator agreement", terms.isError ? "It couldn't be loaded. Close this and try again" : outdated(terms.data) ? "New wording is ready. Read and sign it" : terms.data?.signerName ? "Signed. Read, edit or sign again" : "Read and sign it before you invite")}{row("charges", SlidersHorizontalIcon, "Charges", margin ? `Our margin ${margin}, gateway and GST` : "Our margin, gateway and GST")}{row("hand", PlusIcon, "Add an operator by hand", "For a signed paper agreement")}</div></Sheet>;
}
SettingsSheet.propTypes = { terms: one, onGo: action, onClose: action };

/** The rates that every suggested price and profit is worked out with. */
export function ChargesSheet({ places, onClose }) {
  const client = useQueryClient(), rates = useQuery(ratesOptions()), [edits, setEdits] = useState({}), value = key => edits[key] ?? String(rates.data?.[key] ?? ""), good = (key, max) => value(key) !== "" && Number(value(key)) >= 0 && Number(value(key)) <= max;
  const margin = Number(value("platformFee")) + Number(value("revenueShare")), changed = MARGIN.some(([key]) => key in edits), ready = RATES.every(([key, , max]) => good(key, max)) && (!changed || (MARGIN.every(([key]) => good(key, 100)) && margin <= 100));
  // Set for one food court before the margin became a single setting.
  const odd = rates.data?.platformFee == null ? [] : places.filter(place => place.operatingModel === "OPERATOR_MANAGED" && place.platformCommission != null && (Number(place.platformCommission) !== Number(rates.data.platformFee) || Number(place.spaceCommission) !== Number(rates.data.revenueShare)));
  const numbers = keys => Object.fromEntries(keys.map(([key]) => [key, Number(value(key))])), save = useMutation({ mutationFn: () => saveRates({ ...numbers(RATES), ...(changed && numbers(MARGIN)) }), onSuccess: saved => { client.setQueryData(ratesOptions().queryKey, saved); for (const queryKey of [[...OPERATORS_KEY, "locations"], ["item-pricing"], ["item-pricing-earnings"]]) client.invalidateQueries({ queryKey }); toast.success("Charges saved"); onClose(); } });
  return <Sheet title="Charges" onClose={onClose} busy={save.isPending} onSubmit={() => ready && Object.keys(edits).length && save.mutate()} footer={<Go disabled={!ready || !Object.keys(edits).length} pending={save.isPending}>Save charges</Go>}><Ready query={rates} what="Charges">{() => <>
    <div className="fco-margin"><span><b>Our margin</b><small>Only super admins see it</small></span><strong aria-live="polite">{percent(margin)}</strong></div>{changed && margin > 100 && <p role="alert" className="fco-wrong">Together they can&apos;t be more than 100%.</p>}
    <div className="fco-grid">{[...MARGIN, ...RATES].map(([key, label]) => <Field key={key} label={label} suffix="%" inputMode="decimal" value={value(key)} onChange={event => setEdits(old => ({ ...old, [key]: digits(event.target.value) }))} />)}</div>
    {odd.length > 0 && <div className="fco-note"><b>{odd.map(place => place.name).join(", ")} still {odd.length > 1 ? "use" : "uses"} a different margin</b>{!changed && <button type="button" className="fco-link" onClick={() => setEdits(old => ({ ...old, platformFee: value("platformFee"), revenueShare: value("revenueShare") }))}>Use {percent(margin)} everywhere</button>}{changed && "Save to use the same margin everywhere."}</div>}
    <p className="fco-soft">Used to suggest new prices. Prices already on the menu don&apos;t change.</p><Wrong change={save} text="The charges weren't saved. Try again." /></>}</Ready></Sheet>;
}
ChargesSheet.propTypes = { places: PropTypes.array.isRequired, onClose: action };
