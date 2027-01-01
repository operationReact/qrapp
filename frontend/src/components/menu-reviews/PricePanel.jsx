import { useState } from "react";
import PropTypes from "prop-types";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import FeesTable from "@/components/admin/FeesTable";
import { autoPrice, isOurs, isVendor, lowestForBro, lowestPrice, MAX_SHARE, percentText, shareProblem, splitPrice, usualShare, withShare } from "@/lib/itemPricing";
import { money } from "@/lib/menuReviews";
import { priceGroups, priceRows } from "@/lib/priceRows";
import { Slide } from "./ReviewParts";
import "@/styles/item-pricing.css";

const COLORS = { cost: "#4a4340", profit: "#f0b94a", platform: "#b81838", revenue: "#d4607a", feesTax: "#a39791", gst: "#cdbfb8", gateway: "#e0d6d0", extra: "#7d5bc4" };

/** One item's price as a bill: what the customer pays, who gets it, and the numbers behind it. Without `onChange` it is only shown. */
export function PricePanel({ form, terms: usual, gstRate, onChange }) {
  const [typing, setTyping] = useState(false), [low, setLow] = useState(false);
  const terms = withShare(usual, form.share), operator = isVendor(terms), standard = usualShare(usual), split = splitPrice(form.price, form.estimatedCost, gstRate, terms, form.targetProfit);
  const suggested = autoPrice(form.estimatedCost, form.targetProfit, gstRate, terms), lowest = operator ? lowestForBro(form.estimatedCost, form.targetProfit, gstRate, terms) : lowestPrice(form.estimatedCost, 0, gstRate, terms);
  const rows = split ? priceRows(split, terms, gstRate, form.targetProfit, form.autoPrice && suggested === Number(form.price)) : [], earned = split?.broEarns ?? 0;
  const parts = split && [["cost", split.cost ?? 0, COLORS.cost], ["profit", split.profit ?? 0, COLORS.profit], operator && ["ours", earned, COLORS.platform], ["taxes", split.gst + split.feesTax + split.gateway, COLORS.gst]].filter(Boolean);
  const set = key => value => onChange(key)({ target: { value } }), shareWrong = shareProblem(form.share);
  return <div className="mr-price-panel" data-testid="price-panel">
    <section aria-label="Price"><div className="mr-three">
      <div><small>Customer pays</small>{typing ? <label className="mr-typed">₹<input autoFocus type="number" inputMode="decimal" min="0" step="any" aria-label="Selling price" value={form.price} onChange={onChange("price")} onFocus={e => e.target.select()} onBlur={() => setTyping(false)} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
        : onChange ? <button type="button" aria-label={`Change the selling price, ${form.price ? money(form.price) : "not set"}`} onClick={() => setTyping(true)}><strong key={form.price}>{form.price ? money(form.price) : "Set"}</strong><PencilSimpleIcon weight="bold" aria-hidden="true" /></button> : <strong>{form.price ? money(form.price) : "Not set"}</strong>}</div>
      {split && <><div><small>{operator ? "Operator gets" : "Cost + profit"}</small><strong>{money((split.cost ?? 0) + (split.profit ?? split.left))}</strong></div>
        <div aria-live="polite" data-loss={earned < 0 || (!operator && split.profit < 0) || undefined}><small>{operator ? (earned < 0 ? "Bro & Bro loses" : "Bro & Bro earns") : split.profit < 0 ? "You lose" : "Your profit"}</small><strong key={operator ? earned : split.profit}>{money(Math.abs(operator ? earned : split.profit ?? 0))}</strong></div></>}
    </div>
    {parts && <div className="mr-bar" aria-hidden="true">{parts.map(([key, value, color]) => <i key={key} style={{ flexGrow: Math.max(0, value), background: color }} />)}</div>}
    {onChange && !form.autoPrice && suggested !== null && suggested !== Number(form.price) && <p className="mr-own">You set this price.<button type="button" onClick={() => set("targetProfit")(form.targetProfit)}>Use {money(suggested)}</button></p>}</section>
    {onChange && <section className="mr-slides" aria-label="Numbers behind the price">
      <Slide name="Cost to make" label="Cost to make" unit="₹" value={form.estimatedCost} least={100} tone="cost" onChange={set("estimatedCost")} />
      <Slide name={operator ? "Operator profit" : "Your profit"} label={operator ? "Operator profit" : "Your profit"} unit="%" value={form.targetProfit} least={150} tone="profit" onChange={set("targetProfit")} />
      {operator && <Slide name="Bro & Bro share" label="Bro & Bro share" unit="%" value={form.share ?? String(standard)} max={MAX_SHARE} tone="share" onChange={set("share")}>
        {(shareWrong || usualShare(terms) !== standard) && <p>{shareWrong}<button type="button" onClick={() => set("share")(String(standard))}>Use the usual {percentText(standard)}</button></p>}</Slide>}
    </section>}
    {split && <section className="mr-charges" aria-label="Every charge">
      {priceGroups(rows).map(group => <div key={group.key} className="mr-who" data-who={group.key}><h4><i aria-hidden="true" />{group.name}<b>{group.sum < 0 && "−"}₹{Math.abs(group.sum).toFixed(2)}</b></h4>
        <ul>{group.rows.map(row => <li key={row.key} data-loss={row.loss || undefined}><span>{row.name}{row.short && <small>, {row.short}</small>}</span><b>{row.loss && "−"}₹{Math.abs(row.value).toFixed(2)}</b></li>)}</ul></div>)}
      {isOurs(terms) && split.cost !== null && split.profit !== null && <p className="mr-both">Bro &amp; Bro is the operator here, so the operator&apos;s profit is ours too: <b>₹{(split.profit + earned).toFixed(2)}</b> in all.</p>}
      <p>* ₹{(split.paid - split.gst).toFixed(2)} is the price before food GST.{lowest !== null && <> {operator ? "Bro & Bro loses" : "You lose"} money below <b>₹{lowest}</b>.</>}</p>
      {operator && <details className="ip" open={low} onToggle={e => setLow(e.currentTarget.open)}><summary>Bro &amp; Bro fees with GST</summary>{low && <><FeesTable split={split} terms={terms} /><p>Cash and wallet orders have no online payment fee.</p></>}</details>}</section>}
  </div>;
}
PricePanel.propTypes = { form: PropTypes.object.isRequired, terms: PropTypes.object.isRequired, gstRate: PropTypes.number.isRequired, onChange: PropTypes.func };
