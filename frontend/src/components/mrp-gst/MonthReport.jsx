import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { apiClient } from "@/services";
import { shortDate, today } from "@/components/admin/ExpenseBills";
import { periodLabel, periodRange, shiftMonth } from "@/lib/expenseBills";
import { exact, rateText } from "@/lib/mrpGst";
import { Sum } from "./FollowSale";

const orders = n => `${n} ${Number(n) === 1 ? "order" : "orders"}`;

/** What the CA needs for packed products: our GST after credit, and what belongs to each operator. */
export function MonthReport() {
  const [range, setRange] = useState(() => periodRange("month", today())), next = shiftMonth(range, 1, today());
  const query = useQuery({ queryKey: ["mrp-gst-report", range], queryFn: () => apiClient.get("/api/admin/mrp-gst/report", { params: range }).then(r => r.data) });
  const r = query.data, toPay = Number(r?.toPay || 0), claimed = (r?.bills || []).filter(b => b.gstCredit), unclaimed = (r?.bills || []).filter(b => !b.gstCredit);
  return <>
    <section className="kh-cover" aria-label="GST on MRP products">
      <div className="kh-month"><button type="button" aria-label="Month before" onClick={() => setRange(shiftMonth(range, -1, today()))}><CaretLeftIcon weight="bold" /></button><span className="kh-period">{periodLabel(range)}</span><button type="button" aria-label="Month after" disabled={!next} onClick={() => setRange(next)}><CaretRightIcon weight="bold" /></button></div>
      <p className="kh-total">{r ? exact(Math.abs(toPay)) : query.isError ? "Not loaded" : "…"}</p>
      <p className="kh-compare">{r && (toPay < 0 ? "more GST paid on bills than collected, carried forward" : "GST Bro & Bro pays on its own MRP sales")}</p>
    </section>
    {query.isError && <p className="kh-empty" role="alert"><b>This month couldn’t be loaded</b><button type="button" className="kh-link" onClick={() => query.refetch()}>Try again</button></p>}
    {r && <>
      <NotCounted counts={r.notCounted} />
      <section><h2 className="kh-h">How it’s worked out</h2><Sum name={toPay < 0 ? "Credit carried forward" : "To pay"} total={Math.abs(toPay)} lines={[
        { name: "GST collected on our MRP sales", how: r.ownRates.length ? r.ownRates.map(x => `${rateText(x.rate)}: ${exact(x.tax)} on ${x.quantity} sold`).join(", ") : "No MRP sales of our own", amount: Number(r.collected) },
        { name: "GST already paid to suppliers", how: claimed.length ? `From ${claimed.length} ${claimed.length === 1 ? "bill" : "bills"} with our GST number` : "No bills with our GST number yet", amount: -Number(r.credit) }]} /></section>
      {r.ownLocations.length > 0 && <section><h2 className="kh-h">Our own MRP sales</h2><ul className="as-cards">{r.ownLocations.map(l => <li key={`${l.locationId}-${l.operatingModel}`} className="mg-line"><span className="kh-main"><span className="kh-name">{l.locationName}</span><span className="kh-sub">{orders(l.orders)}, {exact(l.sales)} without GST{Number(l.handling) > 0 && `, ${exact(l.handling)} to the operator`}</span></span><span className="kh-end"><span className="kh-amount">{exact(l.tax)}</span><span className="kh-sub">GST</span></span></li>)}</ul></section>}
      <section><h2 className="kh-h">MRP stock bills</h2>{r.bills.length ? <ul className="as-cards">{[...claimed, ...unclaimed].map(b => <li key={b.id} className="mg-line"><span className="kh-main"><span className="kh-name">{b.vendorName || "Supplier not named"}</span><span className="kh-sub">{shortDate(b.billDate)}{b.billNumber && `, bill ${b.billNumber}`}, {b.locationName}</span></span><span className="kh-end"><span className="kh-amount">{b.gstCredit ? exact(b.tax) : exact(b.total)}</span><span className={`as-tag ${b.gstCredit ? "as-good" : ""}`}>{b.gstCredit ? "GST claimed" : "No GST claimed"}</span></span></li>)}</ul>
        : <p className="kh-empty"><b>No MRP stock bills this month</b>Upload the supplier’s bill and choose “MRP stock”. <Link to="/admin/location-expenses" className="mg-link">Open Bills &amp; Expenses</Link></p>}</section>
      {r.operators.length > 0 && <section><h2 className="kh-h">Operators’ own MRP sales</h2><p className="kh-note">They file this GST. You pass it on in the settlement and pay only the GST on your share and the TCS.</p>
        {r.operators.map(o => <div key={`${o.operatorId}-${o.locationName}`} className="mg-operator"><h3>{o.operatorName}<small>{o.locationName}, {orders(o.orders)}{o.gstin && `, ${o.gstin}`}</small></h3><Rows rows={[["Sales without GST", o.sales], ["GST passed to them", o.tax], [`Our share`, o.share], [`GST on our share, ${rateText(r.commissionTax)}`, o.shareTax], [`TCS, ${rateText(r.tcsPercent)}`, o.tcs]]} /></div>)}</section>}
      <p className="kh-note">Give your CA these figures with the full workbook from <Link to="/admin/gst-sales" className="mg-link">GST Filing Centre</Link>. They make the final claim.</p>
    </>}
  </>;
}

function Rows({ rows }) { return <dl className="mg-rows">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{exact(value)}</dd></div>)}</dl>; }
Rows.propTypes = { rows: (props, name) => (Array.isArray(props[name]) ? null : new Error("rows is required")) };

function NotCounted({ counts }) {
  const notes = [
    counts.termsNotSet > 0 && [`Not counted: ${orders(counts.termsNotSet)} at an operator’s location, until you choose who buys the stock there.`],
    counts.typeNotSet > 0 && [`Not counted: ${orders(counts.typeNotSet)} from before the location was set as self-operated or operator run.`],
    counts.unfinished > 0 && [`Not counted: ${orders(counts.unfinished)} pre-ordered, refunded or not finished yet.`],
  ].filter(Boolean);
  return notes.length > 0 && <div className="mg-alert">{notes.map(([text]) => <p key={text}>{text}</p>)}</div>;
}
NotCounted.propTypes = { counts: (props, name) => (props[name] ? null : new Error("counts is required")) };
