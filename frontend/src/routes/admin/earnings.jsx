import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { apiClient } from "@/services";
import { today } from "@/components/admin/ExpenseBills";
import { PERIODS, periodRange, rupees } from "@/lib/expenseBills";
import { VENDOR, addUp } from "@/lib/itemPricing";
import "@/styles/earnings.css";

export const Route = createFileRoute("/admin/earnings")({ component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><Earnings /></RoleGuard> });

const TYPES = { OPERATOR_MANAGED: "Vendor operated", SELF_OPERATED: "Self-operated", NOT_SET: "Type not set" };
const VIEWS = [["ALL", "All"], ["OPERATOR_MANAGED", "Vendor operated"], ["SELF_OPERATED", "Self-operated"]];
const known = rows => rows.filter(row => row.operatingModel !== "NOT_SET");

function Earnings() {
  const [range, setRange] = useState(() => periodRange("month", today())), [view, setView] = useState("ALL");
  const query = useQuery({ queryKey: ["item-pricing-earnings", range], queryFn: () => apiClient.get("/api/admin/item-pricing/earnings", { params: range }).then(r => r.data) });
  const pick = rows => (rows || []).filter(row => view === "ALL" || row.operatingModel === view);
  const locations = pick(query.data?.locations), items = pick(query.data?.items), counted = known(locations);
  const total = addUp(counted), unset = addUp(locations.filter(row => row.operatingModel === "NOT_SET"));
  const fees = addUp(counted.filter(row => row.operatingModel === VENDOR)), own = addUp(counted.filter(row => row.operatingModel !== VENDOR));
  return <main className="ern" data-testid="earnings-page">
    <header><h1>Revenue &amp; Profit</h1><p>What Bro &amp; Bro earns from each location and dish.</p></header>
    <div className="ern-tabs" role="group" aria-label="Period">{Object.entries(PERIODS).map(([key, label]) => { const r = periodRange(key, today()); return <button key={key} type="button" aria-pressed={r.from === range.from && r.to === range.to} onClick={() => setRange(r)}>{label}</button>; })}</div>
    <div className="ern-tabs" role="group" aria-label="Location type">{VIEWS.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>
    {query.isPending ? <p role="status">Loading earnings…</p> : query.isError ? <p role="alert">Earnings could not be loaded. <button type="button" className="ern-link" onClick={() => query.refetch()}>Try again</button></p> : <>
      {unset.orders > 0 && <p className="ern-note"><strong>{unset.orders} {unset.orders === 1 ? "order" : "orders"} worth {rupees(unset.sales)} not counted.</strong> They were placed before the location was set as self-operated or vendor operated. <Link to="/admin/operators">Set location types</Link></p>}
      {counted.length === 0 ? <p className="ern-card">No paid, finished orders in this period.</p> : <>
        <section className="ern-hero" aria-label="Bro & Bro earnings"><span>Bro &amp; Bro earns</span><strong>{rupees(total.broEarns)}</strong>
          <dl>{fees.orders > 0 && <><div><dt>Platform fees</dt><dd>{rupees(fees.platformFee)}</dd></div><div><dt>Revenue share</dt><dd>{rupees(fees.revenueShare)}</dd></div>{fees.mrpShare > 0 && <div><dt>MRP share</dt><dd>{rupees(fees.mrpShare)}</dd></div>}{fees.ourPackedLeft !== 0 && <div><dt>Our MRP stock at operators</dt><dd>{rupees(fees.ourPackedLeft - fees.ourPackedCost)}</dd></div>}</>}
            {own.orders > 0 && <div><dt>Profit at self-operated locations</dt><dd>{rupees(own.broEarns)}</dd></div>}</dl></section>
        <section className="ern-card"><h2>Total sales <span>{rupees(total.sales)}</span></h2>
          <Bar total={total} own={own} fees={fees} />
          <p className="ern-small">{total.orders} orders. Before rent, salaries and other expenses.{total.gatewayEstimated && " Some gateway fees are estimated until the payment company confirms them."}</p>
          {total.quantityWithoutCost > 0 && <p className="ern-note">{total.quantityWithoutCost} items sold have no food cost, so real profit is lower. <Link to="/admin/menu">Add missing costs</Link></p>}</section>
        <Rows title="By location" rows={known(locations)} nameOf={row => row.locationName} noteOf={row => [TYPES[row.operatingModel], row.operatorName, `${row.orders} orders`]} />
        <Rows title="By menu item" rows={known(items)} nameOf={row => row.itemName} noteOf={row => [`${row.quantity} sold`, row.locationName]} />
      </>}
      {query.data.ordersLeftOut > 0 && <p className="ern-small">{query.data.ordersLeftOut} paid orders are left out because they are pre-orders, refunded or not finished yet.</p>}
    </>}
  </main>;
}

function Bar({ total, own, fees }) {
  const parts = [["Bro & Bro earns", total.broEarns, "#9f1b32"], ["Paid to operators", total.vendorReceives, "#1d6f5c"], ["What our food and stock cost", own.foodCost + fees.ourPackedCost, "#a8a29e"],
    ["GST we pay the government", total.gst - total.operatorPackedGst + total.commissionTax, "#e3a63a"], ["MRP GST passed to operators", total.operatorPackedGst, "#c98a2b"], ["Payment gateway, with GST", total.gateway, "#7c8fb0"]].filter(([, value]) => Math.abs(value) >= 0.005);
  return <><div className="ern-bar" aria-hidden="true">{parts.map(([name, value, color]) => <i key={name} style={{ width: `${Math.max(0, value) / total.sales * 100}%`, background: color }} />)}</div>
    <ul className="ern-parts">{parts.map(([name, value, color]) => <li key={name}><i aria-hidden="true" style={{ background: color }} /><span>{name}</span><b>{rupees(value)}</b></li>)}</ul></>;
}

function Rows({ title, rows, nameOf, noteOf }) {
  const [all, setAll] = useState(false), shown = all ? rows : rows.slice(0, 10);
  return <section className="ern-card"><h2>{title}</h2><table><thead><tr><th scope="col">Name</th><th scope="col">Sales</th><th scope="col">Operator</th><th scope="col">Bro &amp; Bro</th></tr></thead>
    <tbody>{shown.map(row => <tr key={`${row.locationId}-${row.itemId ?? ""}-${row.operatingModel}-${row.operatorName ?? ""}`}><th scope="row">{nameOf(row)}<small>{noteOf(row).filter(Boolean).join(", ")}</small></th>
      <td>{rupees(Math.round(row.sales))}</td><td>{row.operatingModel === VENDOR ? rupees(Math.round(row.vendorReceives)) : "None"}</td><td data-loss={row.broEarns < 0}>{rupees(Math.round(row.broEarns))}</td></tr>)}</tbody></table>
    {rows.length > 10 && !all && <button type="button" className="ern-link" onClick={() => setAll(true)}>Show all {rows.length}</button>}</section>;
}
