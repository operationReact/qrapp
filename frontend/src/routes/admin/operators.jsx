import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PlusIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { RoleGuard } from "@/components/RoleGuard";
import { Ready, Tabs, Top } from "@/components/operator-admin/Parts";
import { Courts, DefaultOperator, People, Person } from "@/components/operator-admin/People";
import { AnswerSheet, AnsweredSheet } from "@/components/operator-admin/Suggestions";
import { BankSheet, CancelSheet, ChargesSheet, CourtSheet, DetailsSheet, EditSheet, FixSheet, HandSheet, InviteSheet, LinkSheet, LoginSheet, RemoveSheet, ReviewSheet, SettingsSheet } from "@/components/operator-admin/Sheets";
import { TermsSheet } from "@/components/partner-admin/PartnerInvite";
import { OPERATOR_TERMS_DRAFT } from "@/content/operatorTermsDraft";
import { outdated } from "@/lib/operatorAdmin";
import { everyone, owedTo } from "@/lib/operatorWorkspace";
import { ROLE } from "@/lib/roles";
import { foodCourtsOptions, OPERATORS_KEY, operatorsOptions, settlementsOptions } from "@/services/operating-model-service";
import { approveOperatorTerms, getOperatorInvites, getOperatorTerms } from "@/services/operator-onboarding-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/mrp-compact.css";
import "@/styles/partner-admin.css";
import "@/styles/signature-pad.css";

export const Route = createFileRoute("/admin/operators")({
  validateSearch: search => ({ ...(search.tab === "courts" ? { tab: "courts" } : {}), ...(/^[io]\d+$/.test(search.who) ? { who: search.who } : {}) }),
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><OperatorsPage /></RoleGuard>,
});
const AGREEMENT = { queryKey: ["operator-terms"], draft: OPERATOR_TERMS_DRAFT, save: approveOperatorTerms, title: "Your agreement, for every operator", paper: "Food court operator agreement", other: "operator", check: "Check the examples, payment, cash and notice parts, and have a lawyer and your CA read it.", newer: "There's a newer draft. It is written formally, and has realistic examples, and asks operators for a realistic making cost and profit." };

/** Who runs each food court: every operator and invitation on one tab, every food court on the other. */
function OperatorsPage() {
  const { tab, who } = Route.useSearch(), navigate = useNavigate(), operators = useQuery(operatorsOptions()), courts = useQuery(foodCourtsOptions()), invitations = useQuery({ queryKey: [...OPERATORS_KEY, "onboarding"], queryFn: getOperatorInvites }), payouts = useQuery(settlementsOptions()), terms = useQuery({ queryKey: AGREEMENT.queryKey, queryFn: getOperatorTerms });
  const [sheet, setSheet] = useState(null), [links, setLinks] = useState({}), queries = [operators, courts, invitations, payouts], all = { operators: operators.data || [], places: courts.data || [], invites: invitations.data || [], owed: id => owedTo(payouts.data || [], id) };
  const query = { isPending: queries.some(row => row.isPending), isError: queries.some(row => row.isError), refetch: () => queries.filter(row => row.isError).forEach(row => row.refetch()), data: true };
  const people = everyone(all.operators, all.places, all.invites), person = who && people.find(row => row.key === who), owed = person?.id ? all.owed(person.id) : 0;
  const go = search => { navigate({ to: "/admin/operators", search }); window.scrollTo(0, 0); }, home = () => go({}), show = (name, more) => setSheet({ name, ...more }), close = () => setSheet(null), keep = made => setLinks(old => ({ ...old, [made.id]: made }));
  const made = result => { keep(result); if (result.sent) home(); else go({ who: `i${result.id}` }); }, common = { all, onClose: close }, row = person?.papers;
  const SHEETS = {
    court: () => <CourtSheet {...common} place={sheet.place} pick={sheet.pick} people={people} onInvite={place => show("invite", { place })} />,
    invite: () => <InviteSheet {...common} terms={terms} place={sheet.place} onSign={() => show("agreement")} onMade={made} />,
    correct: () => person?.invite && <InviteSheet {...common} terms={terms} previous={person.invite} onSign={() => show("agreement")} onMade={keep} />,
    link: () => person && <LinkSheet {...common} person={person} />,
    remove: () => person && <RemoveSheet {...common} person={person} people={people} owed={owed} onDone={home} />,
    login: () => person && <LoginSheet person={person} onClose={close} />,
    edit: () => person && <EditSheet person={person} onClose={close} />,
    cancel: () => person?.invite && <CancelSheet person={person} onDone={home} onClose={close} />,
    review: () => row && <ReviewSheet row={row} onFix={() => show("fix")} onBank={() => show("bank")} onMade={keep} onClose={close} />,
    answer: () => person?.invite && <AnswerSheet person={person} onMade={keep} onClose={close} />,
    answered: () => row && <AnsweredSheet row={row} onClose={close} />,
    fix: () => row && <FixSheet row={row} onMade={result => result?.id && keep(result)} onClose={close} />,
    details: () => person && <DetailsSheet person={person} onBank={() => show("bank")} onClose={close} />,
    bank: () => row && <BankSheet row={row} onClose={close} />,
    settings: () => <SettingsSheet terms={terms} onGo={name => { if (name !== "agreement" || terms.isSuccess) show(name); }} onClose={close} />,
    charges: () => <ChargesSheet places={all.places} onClose={close} />,
    hand: () => <HandSheet onDone={id => go({ who: `o${id}` })} onClose={close} />,
    agreement: () => terms.isSuccess && <TermsSheet agreement={AGREEMENT} terms={terms.data} paid fresh={outdated(terms.data)} onClose={close} />,
  };
  return <main className="fco fco-page" data-testid="operator-workspace">
    {person ? <Top crumb="Operators" title={person.name} onBack={home} /> : <Top crumb="Business operations" title="Operators"><button type="button" className="fco-ico" aria-label="Agreement and charges" onClick={() => show("settings")}><SlidersHorizontalIcon weight="bold" /></button><button type="button" className="fco-btn" data-go disabled={query.isPending || query.isError} onClick={() => show("invite")}><PlusIcon weight="bold" aria-hidden="true" />Invite</button></Top>}
    <div className="fco-body"><Ready query={query} what="Operators">{() => person ? person.isDefault ? <DefaultOperator person={person} invites={all.invites} onSheet={show} /> : <Person key={person.key} person={person} owed={owed} link={person.invite && links[person.invite.id]} onLink={keep} onSheet={show} /> : <>
      <Tabs label="Operators or food courts" value={tab || "operators"} options={[["operators", "Operators", people.filter(item => item.group !== "removed").length], ["courts", "Food courts", all.places.length]]} onChange={key => go(key === "courts" ? { tab: "courts" } : {})} />
      {tab === "courts" ? <Courts {...all} onOpen={place => show("court", { place })} /> : <People rows={people} newTerms={outdated(terms.data)} onTerms={() => show("agreement")} onOpen={key => go({ who: key })} />}</>}</Ready></div>
    {sheet && SHEETS[sheet.name]()}
  </main>;
}
