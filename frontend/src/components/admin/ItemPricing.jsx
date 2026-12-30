import PropTypes from "prop-types";
import { useState } from "react";
import FeesTable from "@/components/admin/FeesTable";
import ValueDial from "@/components/admin/ValueDial";
import { autoPrice, MAX_SHARE, isVendor, lowestForBro, lowestPrice, operatorPaid, percentText, profitOnCost, shareProblem, splitPrice, usualShare, withShare } from "@/lib/itemPricing";
import { priceRows, rupee } from "@/lib/priceRows";
import "@/styles/item-pricing.css";

const COLORS = { cost: "#a8a29e", profit: "#1d6f5c", platform: "#9f1b32", revenue: "#c8485e", feesTax: "#e3a3ad", gst: "#e3a63a", gateway: "#7c8fb0", extra: "#5b2f91" };

/** The price of one dish. Pick a number and slide it; the price, the profit and every charge follow. */
export default function ItemPricing({ form, onPrice, onCost, onProfit, onShare, terms: usual, gstRate, failed }) {
  const terms = withShare(usual, form.share), standard = usualShare(usual), share = usualShare(terms);
  const [picked, setPicked] = useState("cost");
  const operator = isVendor(terms), split = splitPrice(form.price, form.estimatedCost, gstRate, terms, form.targetProfit);
  const suggested = autoPrice(form.estimatedCost, form.targetProfit, gstRate, terms), lowest = operator ? lowestForBro(form.estimatedCost, form.targetProfit, gstRate, terms) : lowestPrice(form.estimatedCost, 0, gstRate, terms), paid = operator ? operatorPaid(form.estimatedCost, form.targetProfit) : null;
  const rows = split ? priceRows(split, terms, gstRate, form.targetProfit, form.autoPrice && suggested === Number(form.price)) : [], loss = split?.profit < 0, percent = split?.profit == null ? null : profitOnCost(split.profit, split.cost);
  const numbers = [
    { key: "cost", name: "Cost to make", unit: "₹", value: form.estimatedCost, max: 10000, placeholder: "50", change: onCost },
    terms && { key: "profit", name: operator ? "Operator profit" : "Your profit", unit: "%", value: form.targetProfit, max: 1000, placeholder: "50", change: onProfit },
    operator && onShare && { key: "share", name: "Our share", unit: "%", value: form.share ?? String(standard), max: MAX_SHARE, placeholder: String(standard), change: onShare },
    { key: "price", name: "Selling price", unit: "₹", value: form.price, max: 10000, placeholder: "0", change: onPrice },
  ].filter(Boolean);
  const now = numbers.find(number => number.key === picked) || numbers[0];
  return <div className="ip" data-testid="item-pricing">
    {terms && <p className="ip-who">{!terms.operatingModel ? "Location type not set" : operator ? <>Operated by <strong>{terms.operatorName}</strong></> : <>Self-operated by <strong>Bro &amp; Bro</strong></>}</p>}
    {failed && <p className="ip-note" role="status">The charges could not be loaded, so the price can't be worked out for you. You can still set it.</p>}
    {terms && !terms.operatingModel && <p className="ip-note" role="status">Choose self-operated or vendor operated for this location in Food Court Operators, Locations. Until then, no platform fee or revenue share is counted.</p>}
    <div className="ip-card ip-main">
      <div className="ip-tiles" role="group" aria-label="Number to change">{numbers.map(({ key, name, unit, value }) => <button key={key} type="button" aria-pressed={key === now.key} onClick={() => setPicked(key)}>
        <span>{name}</span><strong>{value === "" ? "Set" : unit === "₹" ? `₹${value}` : `${value}%`}</strong></button>)}</div>
      <ValueDial key={now.key} name={now.name} unit={now.unit} value={now.value} max={now.max} placeholder={now.placeholder}
        hint={now.key === "profit" ? "% of the cost to make" : now.key === "share" ? "% of the price before food GST" : "Slide, or tap to type"} onChange={value => now.change({ target: { value } })} />
      {now.key === "share" && <p className="ip-parts">{shareProblem(form.share) || <>Platform fee {percentText(terms.platformFee)} + revenue share {percentText(terms.revenueShare)}</>}
        {share !== standard && <button type="button" onClick={() => onShare({ target: { value: String(standard) } })}>Use the usual {percentText(standard)}</button>}</p>}
      {terms && <p className="ip-auto">{form.autoPrice && suggested !== null ? "Selling price is worked out for you, ending in 0, 5 or 9"
        : percent === null ? "Set the cost and profit, and the price is worked out for you"
          : operator ? "You set the price. The operator's profit stays the same" : "You set the price, so the profit follows it"}
        {operator && !form.autoPrice && suggested !== null && suggested !== Number(form.price) && <button type="button" onClick={() => onProfit({ target: { value: form.targetProfit } })}>Use ₹{suggested}</button>}</p>}
      {split && <div className="ip-earn" aria-live="polite">
        {paid !== null ? <p>Operator is paid<strong>{rupee(paid)}</strong><span>cost + {percentText(form.targetProfit)} of cost</span></p>
          : <p data-loss={loss || undefined}>{operator ? (loss ? "Operator loses" : "Operator profit") : (loss ? "You lose" : "Your profit")}<strong>{split.profit === null ? "Set the cost" : rupee(split.profit)}</strong>{percent !== null && <span>{Math.abs(percent)}% of cost</span>}</p>}
        {operator && <p data-loss={split.broEarns < 0 || undefined}>{split.broEarns < 0 ? "Bro & Bro loses" : "Bro & Bro earns"}<strong>{rupee(split.broEarns)}</strong><span>{percentText(share)} of {rupee(split.paid - split.gst)}{split.extra !== 0 && `, ${split.extra > 0 ? "plus" : "less"} ${rupee(split.extra)}`}</span></p>}
      </div>}
    </div>
    {split && <section className="ip-card" aria-label="Where the money goes">
      <p className="ip-total"><span>Customer pays</span><strong>{rupee(split.paid)}</strong></p>
      <div className="ip-bar" aria-hidden="true">{rows.map(row => <i key={row.key} style={{ width: `${Math.max(0, row.value) / split.paid * 100}%`, background: COLORS[row.key] }} />)}</div>
      <ul>{rows.map(row => <li key={row.key} data-loss={row.loss || undefined}><i aria-hidden="true" style={{ background: COLORS[row.key] }} /><span>{row.name}{row.note && <small>{row.note}</small>}</span><span>{row.loss && "−"}{rupee(row.value)}</span></li>)}</ul>
    </section>}
    {split && operator && <section className="ip-card" aria-label="Bro & Bro fees"><FeesTable split={split} terms={terms} /></section>}
    {split && <p className="ip-small">{lowest !== null && <>{operator ? "Bro & Bro loses" : "You lose"} money below <b>₹{lowest}</b>. </>}Cash and wallet orders have no online payment fee.</p>}
  </div>;
}
ItemPricing.propTypes = {
  form: PropTypes.shape({ price: PropTypes.string, estimatedCost: PropTypes.string, targetProfit: PropTypes.string, share: PropTypes.string, autoPrice: PropTypes.bool }).isRequired,
  onPrice: PropTypes.func.isRequired, onCost: PropTypes.func.isRequired, onProfit: PropTypes.func.isRequired, onShare: PropTypes.func,
  terms: PropTypes.object, gstRate: PropTypes.number, failed: PropTypes.bool,
};
