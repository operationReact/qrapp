import PropTypes from "prop-types";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { HandCoins, Landmark, Store } from "lucide-react";
import { ErrorState, formatNumber, formatTrend, Panel, PanelHeader, Skeleton } from "./DashboardPrimitives";
import { moneySummary } from "@/lib/moneySummary";
import "@/styles/money-panel.css";

const rupees = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: Math.abs(value) < 1000 ? 2 : 0, minimumFractionDigits: Math.abs(value) < 1000 ? 2 : 0 }).format(value);
const ICONS = { earns: HandCoins, gst: Landmark, operators: Store };
const dayName = day => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** What Bro & Bro keeps, what goes to the government and what goes to operators. Super admin only: it covers every location. */
export default function MoneyPanel({ query, previous, periodLabel }) {
  const [picked, setPicked] = useState("earns"), [day, setDay] = useState(null);
  const money = query.data ? moneySummary(query.data) : null, before = previous ? moneySummary(previous) : null;
  const now = money?.views.find(view => view.key === picked), top = now ? Math.max(...now.days.map(d => Math.abs(d.value)), 0.01) : 1;
  const chosen = now?.days.find(d => d.day === day), last = now ? now.days[now.days.length - 1] : null;
  return <Panel className="adp-money rounded-[16px] border-[#E8E2DD] shadow-none">
    <PanelHeader action="Full report" to="/admin/earnings">Bro &amp; Bro money</PanelHeader>
    <div className="mny" data-testid="money-panel">
      <p className="mny-sub">{periodLabel}, paid and finished orders</p>
      {query.isLoading ? <Skeleton className="h-56 w-full" /> : query.error ? <ErrorState message="Unable to load earnings and GST." onRetry={query.refetch} /> : money && <>
        <div className="mny-tabs" role="group" aria-label="Choose what to see">{money.views.map(({ key, name, value }) => {
          const Icon = ICONS[key], trend = before ? formatTrend(value, before.views.find(view => view.key === key).value) : null;
          return <button key={key} type="button" data-kind={key} aria-pressed={key === picked} onClick={() => { setPicked(key); setDay(null); }}>
            <Icon size={16} aria-hidden="true" /><span>{name}</span><strong data-loss={value < 0 || undefined}>{rupees(value)}</strong>{trend != null && Math.abs(trend) >= 0.5 && <small>{trend > 0 ? "↑" : "↓"} {formatNumber(Math.abs(trend))}%<span className="sr-only"> {trend > 0 ? "more" : "less"} than the period before</span></small>}</button>;
        })}</div>
        <div className="mny-detail" data-kind={picked}>
          {now.rows.length === 0 ? <p className="mny-note">{now.empty}</p> : <ul>{now.rows.map(row => <li key={row.key}>
            <span>{row.name}{row.note && <small>{row.note}</small>}</span><b data-loss={row.value < 0 || undefined}>{rupees(row.value)}</b>
            <i aria-hidden="true"><i style={{ width: `${now.value > 0 ? Math.max(0, Math.min(100, row.value / now.value * 100)) : 0}%` }} /></i></li>)}</ul>}
          {now.days.length > 1 && <figure><figcaption><span>Day by day</span><span aria-live="polite">{dayName((chosen || last).day)} <b>{rupees((chosen || last).value)}</b></span></figcaption>
            <div className="mny-days">{now.days.map(d => <button key={d.day} type="button" aria-label={`${dayName(d.day)}, ${rupees(d.value)}`} aria-pressed={d.day === (chosen || last).day} onClick={() => setDay(d.day)}>
              <i data-loss={d.value < 0 || undefined} style={{ height: `${Math.max(3, Math.abs(d.value) / top * 100)}%` }} /></button>)}</div></figure>}
          {now.note && <p className="mny-note">{now.note} {picked === "gst" && <Link to="/admin/gst-sales">GST sales file</Link>}</p>}
        </div>
        <dl className="mny-facts">{money.facts.map(fact => <div key={fact.name}><dt>{fact.name}</dt><dd>{fact.count ? formatNumber(fact.value) : fact.percent ? `${fact.value}%` : rupees(fact.value)}</dd></div>)}</dl>
        {money.warnings.length > 0 && <ul className="mny-warn">{money.warnings.map(text => <li key={text}>{text}</li>)}</ul>}
      </>}
    </div>
  </Panel>;
}
MoneyPanel.propTypes = { query: PropTypes.object.isRequired, previous: PropTypes.object, periodLabel: PropTypes.string };
