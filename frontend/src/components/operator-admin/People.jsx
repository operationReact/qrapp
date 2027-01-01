import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowsLeftRightIcon, CaretRightIcon, ChatCircleTextIcon, CheckIcon, CopyIcon, FileTextIcon, LinkBreakIcon, MagnifyingGlassIcon, PaperPlaneTiltIcon, PencilSimpleIcon, PhoneIcon, PlusIcon, TrashIcon, WalletIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { inviteError, linkFor, whatsAppLink } from "@/lib/operatorAdmin";
import { DOTS, findPeople, KINDS, kindOf, openInvite, rupees, workspaceError } from "@/lib/operatorWorkspace";
import { accountsOptions, OPERATORS_KEY, restoreOperator, switchAccount } from "@/services/operating-model-service";
import { getOperatorAgreementPdf, sendOperatorLinkAgain } from "@/services/operator-onboarding-service";
import { Avatar, Chips, Ready, Steps } from "./Parts";

const FILTERS = [["all", "All", row => row.group !== "removed"], ["check", "To check", row => row.ours, "check"], ["live", "Live", row => row.group === "live", "live"], ["joining", "Joining", row => row.group === "joining", "invited"], ["removed", "Removed", row => row.group === "removed", "removed"]];
const many = PropTypes.array.isRequired, action = PropTypes.func.isRequired, one = PropTypes.object.isRequired;

/** Everyone who runs a food court, or is about to. */
export function People({ rows, onOpen, newTerms, onTerms }) {
  const [filter, setFilter] = useState("all"), [words, setWords] = useState(""), waiting = rows.filter(row => row.ours), found = findPeople(rows.filter(FILTERS.find(([key]) => key === filter)[2]), words);
  const options = FILTERS.map(([key, name, test, tone]) => [key, name, rows.filter(test).length, tone]).filter(([key, , count]) => key === "all" || count || key === filter);
  return <>
    {waiting.length > 0 && filter === "all" && !words && <button type="button" className="fco-wait" onClick={() => waiting.length === 1 ? onOpen(waiting[0].key) : setFilter("check")}><b>{waiting.length}</b><span><b>Waiting for you</b><small>{waiting.length > 1 ? waiting.map(row => row.name).join(", ") : waiting[0].signed ? `${waiting[0].name} signed. Check and approve` : `${waiting[0].name}: ${waiting[0].text}`}</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button>}
    {newTerms && <button type="button" className="fco-card fco-row" onClick={onTerms}><FileTextIcon className="fco-mark" weight="bold" aria-hidden="true" /><span><b>New agreement wording is ready</b><small>Realistic examples and costs. Read and sign it, so invitations carry it</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button>}
    <label className="fco-find"><MagnifyingGlassIcon weight="bold" aria-hidden="true" /><input type="search" aria-label="Search operators" placeholder="Name, phone or food court" value={words} onChange={event => setWords(event.target.value)} /></label>
    <Chips label="Show" value={filter} options={options} onChange={setFilter} />
    {!found.length ? <div className="fco-card fco-none"><b>Nobody here</b><button type="button" className="fco-link" style={{ alignSelf: "center" }} onClick={() => { setWords(""); setFilter("all"); }}>Show everyone</button></div>
      : <div className="fco-card">{found.map(row => <button key={row.key} type="button" className="fco-row" onClick={() => onOpen(row.key)}><Avatar name={row.name} /><span><b>{row.name}</b><small>{row.where}</small></span><i className="fco-pill" data-tone={row.tone}>{row.label}</i>{row.group === "joining" && <span data-tone={row.tone} style={{ flex: "1 0 100%" }}><Steps at={row.step} label={row.label} /></span>}</button>)}</div>}
  </>;
}
People.propTypes = { rows: many, onOpen: action, newTerms: PropTypes.bool, onTerms: action };

/** Every food court, by who runs it. */
export function Courts({ places, operators, invites, onOpen }) {
  if (!places.length) return <div className="fco-card fco-none"><b>No food courts yet</b><p>Add one in Locations first.</p></div>;
  const say = (place, kind) => { const invite = openInvite(place, invites); return kind === "off" ? "Customers can't order here" : invite ? `${invite.legalName || invite.businessName} is joining` : kind === "operator" ? operators.find(row => row.id === place.operatorId)?.legalName || place.operatorName : "Our usual share is in every price"; };
  return Object.entries(KINDS).map(([kind, name]) => { const rows = places.filter(place => kindOf(place) === kind); return rows.length > 0 && <section key={kind} style={{ display: "contents" }}><h2>{name} <span>{rows.length}</span></h2><div className="fco-card">{rows.map(place => <button key={place.id} type="button" className="fco-row" onClick={() => onOpen(place)}><i className="fco-dot" style={{ "--dot": DOTS[kind] }} aria-hidden="true" /><span><b>{place.name}</b><small>{say(place, kind)}</small></span><em>Change</em></button>)}</div></section>; });
}
Courts.propTypes = { places: many, operators: many, invites: many, onOpen: action };

/** Bro & Bro itself. It has no papers, payouts or logins to look after, only the food courts it runs. */
export function DefaultOperator({ person, invites, onSheet }) {
  return <>
    <section className="fco-card fco-who" aria-label="Bro & Bro"><div className="fco-row"><Avatar name={person.name} big /><span><b>Bro &amp; Bro</b><small>Runs every food court without another operator</small></span><i className="fco-pill" data-tone={person.tone}>{person.label}</i></div>
      <p className="fco-soft">Always here. Prices carry the same share as with any operator, and nobody needs to be paid out.</p></section>
    <h2>Food courts <span>{person.courts.length}</span></h2>
    <div className="fco-card">{!person.courts.length && <p className="fco-soft fco-pad">Every food court has another operator.</p>}{person.courts.map(place => { const invite = openInvite(place, invites); return <button key={place.id} type="button" className="fco-row" onClick={() => onSheet("court", { place })}><span><b>{place.name}</b><small>{!place.active ? "Customers can't order here" : invite ? `${invite.legalName || invite.businessName} is joining` : "Open"}</small></span><em>Change</em></button>; })}</div>
  </>;
}
DefaultOperator.propTypes = { person: one, invites: many, onSheet: action };

/** One operator, or one person joining: everything about them and everything that can be done. */
export function Person({ person, owed, link, onLink, onSheet }) {
  const client = useQueryClient(), [drawing, setDrawing] = useState(null), { papers, invite } = person, live = person.group === "live", joining = person.group === "joining", asked = Boolean(invite?.suggestionsAt) && joining, editable = invite && !asked && ["INVITED", "CHANGES_REQUIRED"].includes(invite.status), url = link && linkFor(link.token, link.activation);
  const copy = async text => { try { await navigator.clipboard.writeText(text); toast.success("Link copied"); } catch { toast.error("Couldn't copy the link. Try again."); } };
  // An invitation that goes out again carries the agreement of today.
  const again = useMutation({ mutationFn: () => sendOperatorLinkAgain(invite.id, editable ? { locationId: invite.locationId, businessName: invite.businessName, contactName: invite.contactName, email: invite.email, phone: invite.phone, settlementCycle: "DAILY", validityDays: 7, cc: (invite.cc || "").split("\n").filter(Boolean) } : undefined, setDrawing),
    onSuccess: made => { onLink(made); client.invalidateQueries({ queryKey: OPERATORS_KEY }); if (made.sent) toast.success("Link sent again by email"); else toast.error("The email didn't go out. Copy the link or share it on WhatsApp."); }, onError: error => toast.error(inviteError(error, "It wasn't sent. Try again.")) });
  const pdf = useMutation({ mutationFn: () => getOperatorAgreementPdf(papers.id), onSuccess: file => { const at = URL.createObjectURL(file), a = document.createElement("a"); a.href = at; a.download = `${person.name} agreement.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(at), 10000); }, onError: () => toast.error("The agreement couldn't be downloaded. Try again.") });
  const back = useMutation({ mutationFn: () => restoreOperator(person.id), onSuccess: () => { toast.success(`${person.name} is back. Link a food court`); client.invalidateQueries({ queryKey: OPERATORS_KEY }); }, onError: error => toast.error(workspaceError(error, "It wasn't changed. Try again.")) });
  const message = url ? `${link.activation ? "You're approved. Set your Bro & Bro password here" : `Run the food court at ${invite.locationName} with Bro & Bro. Read and sign the agreement here`}: ${url}` : "", signed = papers?.signedAt, checked = papers && ["SUBMITTED", "APPROVED", "ACTIVE"].includes(papers.status);
  return <>
    <section className="fco-card fco-who" aria-label={person.name}><div className="fco-row"><Avatar name={person.name} big /><span><b>{person.contact || "No contact person"}</b><small>{person.phone || "No phone number"}</small></span><i className="fco-pill" data-tone={person.tone}>{person.label}</i></div>
      {joining && <div data-tone={person.tone}><Steps at={person.step} label={person.label} /></div>}{invite && <p className="fco-soft">{person.text}</p>}
      {invite?.status === "SUBMITTED" && <button type="button" className="fco-btn" data-go onClick={() => onSheet("review")}><CheckIcon weight="bold" />Check and approve</button>}
      {asked && <button type="button" className="fco-btn" data-go onClick={() => onSheet("answer")}><ChatCircleTextIcon weight="bold" />Reply to suggestions</button>}
      {joining && !asked && invite.status !== "SUBMITTED" && <button type="button" className="fco-btn" data-go disabled={again.isPending} onClick={() => again.mutate()}><PaperPlaneTiltIcon weight="bold" />{drawing !== null ? `Drawing their animation, ${drawing}%` : again.isPending ? "Sending…" : "Send link again"}</button>}
      {(person.phone || live) && <div className="fco-three">{person.phone && <><a className="fco-btn" href={`tel:${person.phone}`}><PhoneIcon weight="bold" />Call</a><a className="fco-btn" target="_blank" rel="noopener noreferrer" href={whatsAppLink(person.phone, message)}><WhatsappLogoIcon weight="bold" />WhatsApp</a></>}
        {joining && !asked && invite.status !== "SUBMITTED" && <button type="button" className="fco-btn" disabled={again.isPending} onClick={() => url ? copy(url) : again.mutate(undefined, { onSuccess: made => copy(linkFor(made.token, made.activation)) })}><CopyIcon weight="bold" />Link</button>}
        {live && <button type="button" className="fco-btn" onClick={() => onSheet("edit")}><PencilSimpleIcon weight="bold" />Edit</button>}</div>}
      {editable && <button type="button" className="fco-link" onClick={() => onSheet("correct")}>Correct their email or number</button>}</section>

    {papers?.answeredAt && !asked && <button type="button" className="fco-card fco-row" onClick={() => onSheet("answered")}><ChatCircleTextIcon className="fco-mark" weight="bold" aria-hidden="true" /><span><b>Suggestions and replies</b><small>{papers.tailored ? "Their agreement has wording agreed with them" : "You kept the wording as it was"}</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button>}

    {owed > 0 && <Link to="/admin/settlements" search={{ to: "operators", operator: person.id }} className="fco-card fco-row"><WalletIcon className="fco-mark" weight="bold" aria-hidden="true" /><span><b>{rupees(owed)} to pay</b><small>Opens Settlements in Finance</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></Link>}

    {live && <><div className="fco-head"><h2>Food courts</h2><button type="button" className="fco-link" onClick={() => onSheet("link")}><PlusIcon weight="bold" />{person.courts.length ? "Link another" : "Link a food court"}</button></div>
      <div className="fco-card">{!person.courts.length && <p className="fco-soft fco-pad">Not linked to a food court. Link one so they can start.</p>}{person.courts.map(place => <div key={place.id} className="fco-court"><b>{place.name}</b><small className="fco-soft">{place.active ? "Paid one day after the gateway settles" : "Turned off, so customers can't order here"}</small><div className="fco-duo"><button type="button" className="fco-btn" onClick={() => onSheet("court", { place })}><ArrowsLeftRightIcon weight="bold" />Change operator</button><button type="button" className="fco-btn" data-plain onClick={() => onSheet("court", { place, pick: "ours" })}><LinkBreakIcon weight="bold" />Unlink</button></div></div>)}</div>
      <Logins operatorId={person.id} onAdd={() => onSheet("login")} /></>}

    {(checked || live) && <><h2>Papers and bank</h2><div className="fco-card"><button type="button" className="fco-row" onClick={() => onSheet("details")}><span><b>Business and bank</b><small>{!papers ? "Added by hand, no papers here" : papers.bankLast4 ? `Bank ending ${papers.bankLast4}, ${papers.bankVerifiedAt ? "verified" : "not verified yet"}` : "Bank account missing"}</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button>
      {signed && <button type="button" className="fco-row" disabled={pdf.isPending} onClick={() => pdf.mutate()}><span><b>Signed agreement</b><small>{pdf.isPending ? "Downloading…" : "Download the PDF"}</small></span><FileTextIcon weight="bold" aria-hidden="true" /></button>}</div></>}

    {live && <button type="button" className="fco-btn" data-danger onClick={() => onSheet("remove")}><TrashIcon weight="bold" />Remove operator</button>}
    {joining && <button type="button" className="fco-btn" data-danger onClick={() => onSheet("cancel")}>Cancel invitation</button>}
    {person.group === "removed" && !invite && <><p className="fco-note">Removed. Past orders, payouts and the agreement are kept.</p><button type="button" className="fco-btn" data-go disabled={back.isPending} onClick={() => back.mutate()}>Bring back</button></>}
  </>;
}
Person.propTypes = { person: one, owed: PropTypes.number.isRequired, link: PropTypes.object, onLink: action, onSheet: action };

const ROLES = { ADMIN: "Food court admin", OPERATOR_ADMIN: "Operator admin", OPERATOR_STAFF: "Staff" };
function Logins({ operatorId, onAdd }) {
  const client = useQueryClient(), options = accountsOptions(operatorId), accounts = useQuery(options);
  const flip = useMutation({ mutationFn: row => switchAccount(operatorId, row.id, !row.switchedOn), onSuccess: (_, row) => { toast.success(row.switchedOn ? `${row.name} can't sign in now` : `${row.name}'s login is on`); client.invalidateQueries({ queryKey: options.queryKey }); }, onError: error => toast.error(workspaceError(error, "It wasn't changed. Try again.")) });
  return <><div className="fco-head"><h2>Logins</h2><button type="button" className="fco-link" onClick={onAdd}><PlusIcon weight="bold" />Add login</button></div>
    <Ready query={accounts} what="Logins">{rows => <div className="fco-card">{!rows.length && <p className="fco-soft fco-pad">Nobody can sign in yet.</p>}{rows.map(row => <div key={row.id} className="fco-row"><span><b>{row.name}</b><small>{ROLES[row.role] || "Staff"}, {!row.switchedOn ? "turned off" : row.active ? "can sign in" : "waits for a food court"}</small></span><button type="button" role="switch" className="fco-switch" aria-checked={Boolean(row.switchedOn)} aria-label={`${row.name} can sign in`} disabled={flip.isPending} onClick={() => flip.mutate(row)}><i aria-hidden="true" /></button></div>)}</div>}</Ready></>;
}
Logins.propTypes = { operatorId: PropTypes.number.isRequired, onAdd: action };
