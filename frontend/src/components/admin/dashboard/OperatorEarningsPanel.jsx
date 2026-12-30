import PropTypes from "prop-types";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import { Wallet } from "lucide-react";
import { PanelHeader } from "./DashboardPrimitives";
import { exact } from "@/lib/mrpGst";
import { operatorEarnings } from "@/lib/operatorEarnings";
import { operatorEarningsOptions } from "@/services/extra-income-service";
import "@/styles/operator-earnings.css";

const dayName = day => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** The operator's own money, first on their dashboard: what they are paid, their profit on the making cost, and their share of our products. */
export default function OperatorEarningsPanel({ locationId, params, previousParams, periodLabel, compare = true }) {
  const query = useQuery(operatorEarningsOptions(locationId, params)), before = useQuery({ ...operatorEarningsOptions(locationId, previousParams), enabled: compare }); // A day that is not over isn't compared with a whole one.
  const [day, setDay] = useState(null);
  const money = query.data ? operatorEarnings(query.data, before.data) : null;
  const chosen = money?.days.find(d => d.day === day) || money?.days.at(-1), top = Math.max(0.01, ...(money?.days || []).map(d => d.value));
  const parts = money ? [...money.rows, { key: "share", name: "Bro & Bro products", value: money.share }].filter(part => part.value > 0) : [];
  return <section className="oe" data-testid="operator-earnings" aria-busy={query.isPending}>
    <PanelHeader>Your earnings</PanelHeader>
    <div className="oe-top">
      <div className="oe-pay"><span className="oe-chip"><Wallet size={18} aria-hidden="true" /></span><div><h3>Your payout</h3>
        <p>{periodLabel}{money && `, from ${money.orders} finished ${money.orders === 1 ? "order" : "orders"}`}{money?.change != null && Math.abs(money.change) >= 1 && <b>{Math.abs(money.change)}% {money.change > 0 ? "more" : "less"} than the period before</b>}</p></div>
        <strong>{money ? `${money.estimated ? "About " : ""}${exact(money.payout)}` : "—"}</strong></div>
      <div className="oe-rate"><h3>Overall profit</h3><strong>{money?.percent == null ? "—" : `${money.percent}%`}</strong>
        <p>{money?.percent == null ? "Shown once an approved dish is sold" : `${exact(money.profit)} on ${exact(money.cost)} making cost`}</p></div>
      <Link to="/admin/extra-income" className="oe-gift"><h3>Bro &amp; Bro exclusive products</h3><CaretRightIcon weight="bold" aria-hidden="true" /><strong>{money ? exact(money.share) : "—"}</strong>
        <p>{money?.productsSold ? `Your share from ${money.productsSold} sold` : "You get a share of the profit on each one sold"}</p></Link>
    </div>
    {query.isError && <p className="oe-error" role="alert">Your payout couldn&apos;t be loaded. <button type="button" onClick={() => query.refetch()}>Try again</button></p>}
    {money && <div className="oe-body">
      {parts.length > 1 && <div className="oe-bar" aria-hidden="true">{parts.map(part => <i key={part.key} data-part={part.key} style={{ flexGrow: part.value }} />)}</div>}
      {money.orders > 0 && <ul>{money.rows.filter(row => row.value > 0).map(row => <li key={row.key}><i data-part={row.key} aria-hidden="true" /><span>{row.name}<small>{row.note}</small></span><b>{exact(row.value)}</b></li>)}</ul>}
      {money.days.length > 1 && <figure><figcaption><span>Payout by day</span><span aria-live="polite">{dayName(chosen.day)} <b>{exact(chosen.value)}</b></span></figcaption>
        <div className="oe-days">{money.days.map(d => <button key={d.day} type="button" aria-label={`${dayName(d.day)}, ${exact(d.value)}`} aria-pressed={d.day === chosen.day} onClick={() => setDay(d.day)}><i style={{ height: `${Math.max(3, d.value / top * 100)}%` }} /></button>)}</div></figure>}
      <p className="oe-note">Bro &amp; Bro pays this after your statement is approved. Parties are paid separately.</p>
    </div>}
  </section>;
}
OperatorEarningsPanel.propTypes = { locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired, params: PropTypes.object.isRequired, previousParams: PropTypes.object.isRequired, periodLabel: PropTypes.string, compare: PropTypes.bool };
