import { useState } from "react";
import PropTypes from "prop-types";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import FeesTable from "@/components/admin/FeesTable";
import { autoPrice, isVendor, lowestForBro, lowestPrice, MAX_SHARE, percentText, shareProblem, splitPrice, usualShare, withShare } from "@/lib/itemPricing";
import { money } from "@/lib/menuReviews";
import { priceRows } from "@/lib/priceRows";
import { Slide } from "./ReviewParts";
import "@/styles/item-pricing.css";

const COLORS = { cost: "#4a4340", profit: "#f0b94a", platform: "#b81838", revenue: "#d4607a", feesTax: "#a39791", gst: "#cdbfb8", gateway: "#e0d6d0", extra: "#7d5bc4" };

/** One item's price as a bill: what the customer pays, who gets it, and the numbers behind it. Without `onChange` it is only shown. */
export function PricePanel({ form, terms: usual, gstRate, onChange }) {
  const [typing, setTyping] = useState(false), [low, setLow] = useState(false);
  const terms = withShare(usual, form.share), operator = isVendor(terms), standard = usualShare(usual), split = splitPrice(form.price, form.estimatedCost, gstRate, terms, form.targetProfit);
  const suggested = autoPrice(form.estimatedCost, form.targetProfit, gstRate, terms), lowest = operator ? lowestForBro(form.estimatedCost, form.targetProfit, gstRate, terms) : lowestPrice(form.estimatedCost, 0, gstRate, terms);
  const rows = split ? priceRows(split, terms, gstRate, form.targetProfit, form.autoPrice && suggested === Number(form.price)) : [], earned = split?.broEarns ?? 0;
  const parts = split && [["Cost", split.cost ?? 0, COLORS.cost], [operator ? "Operator profit" : "Profit", split.profit ?? 0, COLORS.profit], operator && ["Bro & Bro", earned, COLORS.platform], ["GST and payment fee", split.gst + split.feesTax + split.gateway, COLORS.gst]].filter(Boolean);
  const set = key => value => onChange(key)({ target: { value } });
  return <div className="mr-price-panel" data-testid="price-panel">
    <p className="mr-who">{!terms.operatingModel ? "Location type not set" : operator ? <>Operated by <strong>{terms.operatorName}</strong></> : <>Self-operated by <strong>Bro &amp; Bro</strong></>}</p>
    {!terms.operatingModel && <p className="mr-warn">Choose self-operated or vendor operated for this location in Food Court Operators, Locations. Until then, no platform fee or revenue share is counted.</p>}
    <section className="mr-bill" aria-label="Price">
      <div className="mr-bill-top">
        <div><small>Customer pays</small>{typing ? <label className="mr-typed">₹<input autoFocus type="number" inputMode="decimal" min="0" step="any" aria-label="Selling price" value={form.price} onChange={onChange("price")} onFocus={e => e.target.select()} onBlur={() => setTyping(false)} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
          : onChange ? <button type="button" aria-label={`Change the selling price, ${form.price ? money(form.price) : "not set"}`} onClick={() => setTyping(true)}><strong key={form.price}>{form.price ? money(form.price) : "Set"}</strong><PencilSimpleIcon weight="bold" aria-hidden="true" /></button> : <strong>{form.price ? money(form.price) : "Not set"}</strong>}</div>
        {split && <div aria-live="polite" data-loss={earned < 0 || undefined}><small>{operator ? (earned < 0 ? "Bro & Bro loses" : "Bro & Bro earns") : earned < 0 ? "You lose" : "Your profit"}</small><strong key={earned}>{money(Math.abs(earned))}</strong></div>}
      </div>
      {parts && <><div className="mr-bar" aria-hidden="true">{parts.map(([name, value, color]) => <i key={name} style={{ flexGrow: Math.max(0, value), background: color }} />)}</div>
        <ul className="mr-legend">{parts.map(([name, value, color]) => <li key={name}><i aria-hidden="true" style={{ background: color }} />{name}<b>{value < 0 && "−"}{money(Math.abs(value))}</b></li>)}</ul></>}
      {onChange && !form.autoPrice && suggested !== null && suggested !== Number(form.price) && <p className="mr-own">You set this price.{operator && " The operator's profit stays the same."}<button type="button" onClick={() => set("targetProfit")(form.targetProfit)}>Use {money(suggested)}</button></p>}
    </section>
    {onChange && <section className="mr-slides" aria-label="Numbers behind the price">
      <Slide name="Cost to make" label="Cost to make" unit="₹" value={form.estimatedCost} least={100} tone="cost" onChange={set("estimatedCost")} />
      <Slide name={operator ? "Operator profit" : "Your profit"} note="% of cost" label={operator ? "Operator profit" : "Your profit"} unit="%" value={form.targetProfit} least={150} tone="profit" onChange={set("targetProfit")} />
      {operator && <Slide name="Our share" note="% of price before GST" label="Our share" unit="%" value={form.share ?? String(standard)} max={MAX_SHARE} tone="share" onChange={set("share")}>
        <p>{shareProblem(form.share) || `Platform fee ${percentText(terms.platformFee)} + revenue share ${percentText(terms.revenueShare)}`}{usualShare(terms) !== standard && <button type="button" onClick={() => set("share")(String(standard))}>Use the usual {percentText(standard)}</button>}</p></Slide>}
    </section>}
    {split && <details className="mr-charges" open><summary>Every charge</summary>
      <ul>{rows.map(row => <li key={row.key} data-loss={row.loss || undefined}><i aria-hidden="true" style={{ background: COLORS[row.key] }} /><span>{row.name}{row.note && <small>{row.note}</small>}</span><b>{row.loss && "−"}₹{Math.abs(row.value).toFixed(2)}</b></li>)}<li className="is-total"><span>Customer pays</span><b>₹{split.paid.toFixed(2)}</b></li></ul>
      {lowest !== null && <p>{operator ? "Bro & Bro loses" : "You lose"} money below <b>₹{lowest}</b>. Cash and wallet orders have no online payment fee.</p>}</details>}
    {split && operator && <details className="mr-charges ip" open={low} onToggle={e => setLow(e.currentTarget.open)}><summary>Bro &amp; Bro fees with GST</summary>{low && <FeesTable split={split} terms={terms} />}</details>}
  </div>;
}
PricePanel.propTypes = { form: PropTypes.object.isRequired, terms: PropTypes.object.isRequired, gstRate: PropTypes.number.isRequired, onChange: PropTypes.func };
