import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowsClockwiseIcon, BankIcon, CaretDownIcon, DownloadSimpleIcon, HourglassMediumIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { RoleGuard } from "@/components/RoleGuard";
import { today } from "@/components/admin/ExpenseBills";
import { Tabs, Top } from "@/components/operator-admin/Parts";
import { Payouts } from "@/components/operator-admin/Payouts";
import { PayoutDetails, Steps } from "@/components/settlements/PayoutDetails";
import { PERIODS, periodRange, rupees } from "@/lib/expenseBills";
import { downloadBlob } from "@/lib/partnerReports";
import { ROLE } from "@/lib/roles";
import { FILTERS, addUp, bars, payoutsCsv, pick, stateOf } from "@/lib/settlements";
import { checkSettlements, getSettlements } from "@/services/settlements-service";
import "@/styles/settlements.css";

export const Route = createFileRoute("/admin/settlements")({
  validateSearch: search => search.to === "operators" ? { to: "operators", ...(Number(search.operator) > 0 ? { operator: Number(search.operator) } : {}) } : {},
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><SettlementsPage /></RoleGuard>,
});

/** Money coming in from Razorpay, and money going out to the food court operators. */
function SettlementsPage() {
  const { to, operator } = Route.useSearch(), navigate = useNavigate(), go = search => navigate({ to: "/admin/settlements", search });
  return <div className="fco-page">
    <div className="fco" style={{ display: "contents" }}><Top crumb="Finance" title="Settlements" /><div className="fco-body" style={{ paddingBottom: to ? undefined : 0 }}><Tabs label="Money in or out" value={to || "razorpay"} options={[["razorpay", "From Razorpay"], ["operators", "To operators"]]} onChange={key => go(key === "operators" ? { to: key } : {})} />{to && <Payouts operator={operator} onEveryone={() => go({ to })} />}</div></div>
    {!to && <Settlements />}
  </div>;
}

const zone = { timeZone: "Asia/Kolkata" };
const dayText = new Intl.DateTimeFormat("en-IN", { ...zone, weekday: "short", day: "numeric", month: "short", year: "numeric" });
const clock = new Intl.DateTimeFormat("en-IN", { ...zone, hour: "numeric", minute: "2-digit" });
const barName = key => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", ...(key.length === 7 ? { month: "short", year: "numeric" } : { day: "numeric", month: "short" }) }).format(new Date(`${key.length === 7 ? `${key}-01` : key}T00:00:00Z`));
const ACCOUNTS = { all: "Both accounts", new: "New account", old: "Old account" };

function Settlements() {
  const [range, setRange] = useState(() => periodRange("month", today())), [state, setState] = useState("all"), [account, setAccount] = useState("all"), [search, setSearch] = useState(""), [open, setOpen] = useState(null);
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["settlements", range], queryFn: () => getSettlements(range), enabled: Boolean(range.from && range.to && range.from <= range.to), refetchInterval: 60000 });
  const check = useMutation({ mutationFn: checkSettlements, onSuccess: result => { client.invalidateQueries({ queryKey: ["settlements"] }); if (result.problem) toast.error("Razorpay couldn't be read just now. It will be tried again."); else toast.success(result.ran ? "Up to date with Razorpay" : "Already checking with Razorpay"); }, onError: () => toast.error("Couldn't check with Razorpay. Please try again.") });
  const all = query.data?.settlements || [], both = all.some(row => row.oldAccount) && all.some(row => !row.oldAccount);
  const inAccount = pick(all, { account: both ? account : "all" }), rows = pick(inAccount, { state, search }), total = addUp(inAccount);
  const failed = inAccount.filter(row => row.status === "failed").length;
  return <main className="stl" data-testid="settlements-page">
    <header><div><p>Money Razorpay has paid into your bank account.</p></div>
      <button type="button" className="stl-tool" onClick={() => check.mutate()} disabled={check.isPending}><ArrowsClockwiseIcon size={18} className={check.isPending ? "stl-spin" : undefined} />{check.isPending ? "Checking" : "Check now"}</button></header>
    <div className="stl-tabs" role="group" aria-label="Period">{Object.entries(PERIODS).map(([key, label]) => { const r = periodRange(key, today()); return <button key={key} type="button" aria-pressed={r.from === range.from && r.to === range.to} onClick={() => setRange(r)}>{label}</button>; })}</div>
    <div className="stl-dates"><label>From<input type="date" value={range.from} max={range.to} onChange={event => setRange({ ...range, from: event.target.value })} /></label><label>To<input type="date" value={range.to} min={range.from} max={today()} onChange={event => setRange({ ...range, to: event.target.value })} /></label></div>
    {query.isPending ? <p role="status">Loading settlements…</p> : query.isError ? <p role="alert">Settlements couldn&apos;t be loaded. <button type="button" className="stl-link" onClick={() => query.refetch()}>Try again</button></p> : <>
      {!query.data.connected && <p className="stl-note" data-kind="bad">Razorpay isn&apos;t connected, so nothing new will appear here.</p>}
      {query.data.problem && <p className="stl-note">Razorpay couldn&apos;t be read at the last check, so newer payouts may be missing. It is tried again every 10 minutes.</p>}
      {failed > 0 && <button type="button" className="stl-note" data-kind="bad" onClick={() => { setState("failed"); setSearch(""); }}>{failed} {failed === 1 ? "payout" : "payouts"} failed. Tap to see.</button>}
      {both && <div className="stl-tabs" role="group" aria-label="Razorpay account">{Object.entries(ACCOUNTS).map(([key, label]) => <button key={key} type="button" aria-pressed={account === key} onClick={() => { setAccount(key); setOpen(null); }}>{label}</button>)}</div>}
      <section className="stl-hero" aria-label="Paid to bank"><span><BankIcon size={20} weight="fill" aria-hidden="true" />Paid to your bank</span><strong>{rupees(total.settled)}</strong><p>{total.count} {total.count === 1 ? "payout" : "payouts"} in this period</p>
        <Bars rows={inAccount} /></section>
      <section className="stl-way"><HourglassMediumIcon size={24} weight="duotone" aria-hidden="true" /><div><h2>On the way</h2><p>{query.data.onTheWay.payments} online {Number(query.data.onTheWay.payments) === 1 ? "payment" : "payments"} from the last 30 days, before Razorpay&apos;s charges</p></div><b>{rupees(query.data.onTheWay.amount)}</b></section>
      {total.collected > 0 && <section className="stl-card"><h2>Where the money went</h2><Steps total={total} net={total.explained} />{total.waiting > 0 && <p className="stl-small">{total.waiting} {total.waiting === 1 ? "payout is" : "payouts are"} not included yet, because Razorpay hasn&apos;t shared the breakdown.</p>}</section>}
      {(!both || account === "all") && query.data.locations.length > 0 && <Places rows={query.data.locations} />}
      <section className="stl-card"><div className="stl-linehead"><h2>Payouts</h2>{rows.length > 0 && <button type="button" className="stl-tool" onClick={() => downloadBlob(new Blob([payoutsCsv(rows)], { type: "text/csv" }), `settlements-${range.from}-to-${range.to}.csv`, "text/csv")}><DownloadSimpleIcon size={18} />CSV</button>}</div>
        {all.length > 0 && <><div className="stl-chips" role="group" aria-label="Status">{Object.entries(FILTERS).map(([key, label]) => <button key={key} type="button" data-state={key} aria-pressed={state === key} onClick={() => setState(key)}>{label}<small>{pick(inAccount, { state: key }).length}</small></button>)}</div>
          <label className="stl-search"><MagnifyingGlassIcon size={18} aria-hidden="true" /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Bank reference or settlement ID" aria-label="Search payouts" /></label></>}
        {all.length === 0 ? <p className="stl-empty">No payouts in this period. Razorpay usually pays a few working days after customers pay.</p> : rows.length === 0 ? <p className="stl-empty">No payout matches. <button type="button" className="stl-link" onClick={() => { setState("all"); setSearch(""); }}>Clear filters</button></p>
          : <ul className="stl-list">{rows.map(row => { const now = stateOf(row), shown = open === row.id; return <li key={row.id} data-state={now.key}>
            <button type="button" className="stl-row" aria-expanded={shown} onClick={() => setOpen(shown ? null : row.id)}><span><strong>{dayText.format(new Date(row.createdAt))}</strong><small><em>{now.label}</em>{row.oldAccount && <em data-old="true">Old account</em>}{row.complete && `${row.payments} ${Number(row.payments) === 1 ? "payment" : "payments"}`}</small></span><b>{rupees(row.amount)}</b><CaretDownIcon size={16} aria-hidden="true" /></button>
            {shown && <PayoutDetails row={row} />}</li>; })}</ul>}</section>
      <p className="stl-small">{query.data.checkedAt ? `Last checked with Razorpay at ${clock.format(new Date(query.data.checkedAt))}. ` : ""}After Razorpay sends a payout, your bank can take a few hours to show it.</p>
    </>}
  </main>;
}

function Bars({ rows }) {
  const list = bars(rows), most = Math.max(...list.map(bar => bar.amount), 1), [picked, setPicked] = useState(null), bar = list.find(item => item.key === picked) || list.at(-1);
  if (list.length < 2) return null;
  return <div className="stl-bars"><p aria-live="polite">{barName(bar.key)}<b>{rupees(bar.amount)}</b></p><div>{list.map(item => <button key={item.key} type="button" aria-pressed={item === bar} aria-label={`${barName(item.key)}: ${rupees(item.amount)}`} onClick={() => setPicked(item.key)} onPointerEnter={() => setPicked(item.key)}><i style={{ height: `${Math.max(6, item.amount / most * 100)}%` }} /></button>)}</div></div>;
}

function Places({ rows }) {
  const most = Math.max(...rows.map(row => Number(row.settled)), 1);
  return <section className="stl-card"><h2>By location</h2><ul className="stl-places">{rows.map(row => <li key={row.name}><span>{row.name}<small>{[`${row.payments} payments`, `charges ${rupees(Number(row.charges) + Number(row.chargesGst))}`, Number(row.refunds) > 0 && `refunds ${rupees(row.refunds)}`].filter(Boolean).join(" · ")}</small></span><b>{rupees(row.settled)}</b><i aria-hidden="true"><em style={{ width: `${Math.max(0, Number(row.settled)) / most * 100}%` }} /></i></li>)}</ul></section>;
}
