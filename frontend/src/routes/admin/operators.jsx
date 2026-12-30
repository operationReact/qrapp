import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CaretRightIcon, CheckCircleIcon, EnvelopeSimpleIcon, MapPinIcon, PlusIcon, StorefrontIcon, WalletIcon } from "@phosphor-icons/react";
import { RoleGuard } from "@/components/RoleGuard";
import { Directory } from "@/components/operator-admin/Directory";
import { FoodCourts, FoodCourtSheet } from "@/components/operator-admin/FoodCourts";
import { Money } from "@/components/operator-admin/Money";
import { OperatorInvites } from "@/components/operator-admin/OperatorInvites";
import { operatorState } from "@/lib/operatorAdmin";
import { KINDS, kindOf, settlementState } from "@/lib/operatorWorkspace";
import { ROLE } from "@/lib/roles";
import { foodCourtsOptions, OPERATORS_KEY, operatorsOptions, settlementsOptions } from "@/services/operating-model-service";
import { getOperatorInvites } from "@/services/operator-onboarding-service";
import "@/styles/exclusive-menu.css";
import "@/styles/operators.css";

export const Route = createFileRoute("/admin/operators")({ component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><OperatorsPage /></RoleGuard> });
const TABS = [{ key: "operators", name: "Operators", Icon: StorefrontIcon }, { key: "invitations", name: "Invitations", Icon: EnvelopeSimpleIcon }, { key: "places", name: "Food courts", Icon: MapPinIcon }, { key: "money", name: "Money", Icon: WalletIcon }];

function OperatorsPage() {
  const operators = useQuery(operatorsOptions()), foodCourts = useQuery(foodCourtsOptions()), invitations = useQuery({ queryKey: [...OPERATORS_KEY, "onboarding"], queryFn: getOperatorInvites }), settlements = useQuery(settlementsOptions());
  const [tab, setTab] = useState("operators"), [selected, setSelected] = useState(null), [inviting, setInviting] = useState(false), [placeId, setPlaceId] = useState(null), [moneyTab, setMoneyTab] = useState("settlements"), [payee, setPayee] = useState("");
  const places = foodCourts.data || [], invites = invitations.data || [], place = places.find(row => row.id === placeId), open = places.filter(row => row.active), theirs = open.filter(row => kindOf(row) === "operator").length;
  const waiting = invites.map(row => ({ row, state: operatorState(row) })).filter(({ state }) => state.ours), owed = (settlements.data || []).map(draft => ({ draft, state: settlementState(draft) })).filter(({ state }) => state.next);
  const go = next => { setTab(next); setSelected(null); setPayee(""); }, invite = () => { setPlaceId(null); setTab("invitations"); setInviting(true); }, openPlace = id => { setInviting(false); setPlaceId(id); };
  const todo = [...waiting.map(({ row, state }) => ({ key: `i${row.id}`, title: row.legalName || row.businessName, text: state.text, run: () => go("invitations") })), ...owed.map(({ draft, state }) => ({ key: `s${draft.id}`, title: `${draft.operatorName}, settlement ${draft.id}`, text: state.next, run: () => { go("money"); setMoneyTab("settlements"); } }))], badge = { invitations: waiting.length, money: owed.length };
  return <main className="xm xm-page fco" data-testid="operator-workspace">
    <nav className="fco-tabs" aria-label="Operator management sections">{TABS.map(item => { const { key, name } = item; return <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => go(key)}><item.Icon weight={tab === key ? "fill" : "regular"} aria-hidden="true" />{name}{badge[key] > 0 && <em aria-hidden="true">{badge[key]}</em>}</button>; })}</nav>
    {tab === "operators" && !selected && <section className="xm-hero fco-hero"><div className="fco-head"><h2>{foodCourts.isSuccess ? open.length ? `${theirs} of ${open.length} open food ${open.length === 1 ? "court" : "courts"} run by operators` : "No open food courts" : "Food courts"}</h2><button type="button" className="fco-invite" onClick={invite}><PlusIcon weight="bold" aria-hidden="true" />Invite operator</button></div>
      {open.length > 0 && <button type="button" className="fco-map" aria-label="See every food court" onClick={() => go("places")}><span>{[...open].sort((a, b) => Object.keys(KINDS).indexOf(kindOf(a)) - Object.keys(KINDS).indexOf(kindOf(b))).map(row => <i key={row.id} data-kind={kindOf(row)} />)}</span><span>{Object.entries(KINDS).map(([kind, name]) => { const count = open.filter(row => kindOf(row) === kind).length; return count > 0 && <small key={kind} data-kind={kind}>{count} {name.toLowerCase().replace("bro & bro", "Bro & Bro")}</small>; })}</span></button>}
      {invitations.isSuccess && (todo.length ? <ul className="fco-todo" aria-label="Waiting for you">{todo.slice(0, 3).map(row => <li key={row.key}><button type="button" onClick={row.run}><span><b>{row.title}</b><small>{row.text}</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button></li>)}{todo.length > 3 && <li><small>And {todo.length - 3} more</small></li>}</ul> : <p className="fco-clear"><CheckCircleIcon weight="fill" aria-hidden="true" />Nothing is waiting for you</p>)}</section>}
    {tab === "operators" && <Directory operators={operators} places={places} selected={selected} onSelect={setSelected} onInvite={invite} onPlace={openPlace} onSettlements={id => { setTab("money"); setMoneyTab("settlements"); setPayee(id); }} />}
    <div hidden={tab !== "invitations"}><OperatorInvites locations={places} open={inviting} onOpen={() => setInviting(true)} onClose={() => setInviting(false)} onPlace={openPlace} /></div>
    {tab === "places" && <FoodCourts query={foodCourts} invites={invites} onOpen={openPlace} />}
    {tab === "money" && <Money tab={moneyTab} onTab={setMoneyTab} operators={operators.data || []} places={places} operator={payee} onOperator={setPayee} />}
    {place && <FoodCourtSheet key={`${place.id}-${place.revisionId}`} place={place} operators={operators.data || []} invites={invites} onInvite={invite} onClose={() => setPlaceId(null)} />}
  </main>;
}
