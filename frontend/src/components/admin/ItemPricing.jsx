import PropTypes from "prop-types";
import { useState } from "react";
import ValueDial from "@/components/admin/ValueDial";
import { autoPrice, feeLines, isVendor, lowestForBro, lowestPrice, operatorPaid, percentText, profitOnCost, splitPrice } from "@/lib/itemPricing";
import "@/styles/item-pricing.css";

const rupee = value => `₹${Math.abs(Number(value)).toFixed(2)}`;
const COLORS = { cost: "#a8a29e", profit: "#1d6f5c", platform: "#9f1b32", revenue: "#c8485e", feesTax: "#e3a3ad", gst: "#e3a63a", gateway: "#7c8fb0", extra: "#5b2f91" };

/** Where every rupee of the price goes, one charge to a row. The rows add up to the price. */
function rowsOf(split, terms, gstRate) {
  const operator = isVendor(terms), loss = split.profit < 0, who = operator ? "Operator" : "Your";
  return [
    split.profit !== null && { key: "cost", name: "Cost to make", value: split.cost },
    split.profit === null ? { key: "profit", name: "Left for cost and profit", value: split.left } : { key: "profit", name: `${who} ${loss ? "loss" : "profit"}`, value: split.profit, loss },
    operator && { key: "platform", name: `Platform fee, ${percentText(terms.platformFee)}`, value: split.platformFee },
    operator && { key: "revenue", name: `Revenue share, ${percentText(terms.revenueShare)}`, value: split.revenueShare },
    split.feesTax > 0 && { key: "feesTax", name: `GST on both fees, ${percentText(terms.commissionTax)}`, value: split.feesTax },
    { key: "gst", name: `GST on food, ${percentText(gstRate)}`, value: split.gst },
    split.extra !== 0 && { key: "extra", name: split.extra < 0 ? "Difference, paid by Bro & Bro" : "Extra, kept by Bro & Bro", value: split.extra, loss: split.extra < 0 },
    { key: "gateway", name: `Online payment fee, ${percentText(terms.gatewayFee)} + GST`, value: split.gateway },
  ].filter(Boolean);
}

const Cell = ({ value, percent }) => <td>{rupee(value)}<small>{percentText(percent)}</small></td>;
Cell.propTypes = { value: PropTypes.number.isRequired, percent: PropTypes.number.isRequired };

/** The price of one dish. Pick a number and slide it; the price, the profit and every charge follow. */
export default function ItemPricing({ form, onPrice, onCost, onProfit, terms, gstRate, failed }) {
  const [picked, setPicked] = useState("cost");
  const operator = isVendor(terms), split = splitPrice(form.price, form.estimatedCost, gstRate, terms, form.targetProfit);
  const suggested = autoPrice(form.estimatedCost, form.targetProfit, gstRate, terms), lowest = operator ? lowestForBro(form.estimatedCost, form.targetProfit, gstRate, terms) : lowestPrice(form.estimatedCost, 0, gstRate, terms), paid = operator ? operatorPaid(form.estimatedCost, form.targetProfit) : null;
  const rows = split ? rowsOf(split, terms, gstRate) : [], loss = split?.profit < 0, percent = split?.profit == null ? null : profitOnCost(split.profit, split.cost);
  const fees = split && operator ? feeLines(split, terms) : null;
  const numbers = [
    { key: "cost", name: "Cost to make", unit: "₹", value: form.estimatedCost, max: 10000, placeholder: "50", change: onCost },
    terms && { key: "profit", name: operator ? "Operator profit" : "Your profit", unit: "%", value: form.targetProfit, max: 1000, placeholder: "50", change: onProfit },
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
        hint={now.key === "profit" ? "Slide or type, % of cost" : "Slide, or tap to type"} onChange={value => now.change({ target: { value } })} />
      {terms && <p className="ip-auto">{form.autoPrice && suggested !== null ? "Selling price is worked out for you, ending in 0, 5 or 9"
        : percent === null ? "Set the cost and profit, and the price is worked out for you"
          : operator ? "You set the price. The operator's profit stays the same" : "You set the price, so the profit follows it"}
        {operator && !form.autoPrice && suggested !== null && suggested !== Number(form.price) && <button type="button" onClick={() => onProfit({ target: { value: form.targetProfit } })}>Use ₹{suggested}</button>}</p>}
      {split && <div className="ip-earn" aria-live="polite">
        {paid !== null ? <p>Operator is paid<strong>{rupee(paid)}</strong><span>cost + {percentText(form.targetProfit)} profit</span></p>
          : <p data-loss={loss || undefined}>{operator ? (loss ? "Operator loses" : "Operator profit") : (loss ? "You lose" : "Your profit")}<strong>{split.profit === null ? "Set the cost" : rupee(split.profit)}</strong>{percent !== null && <span>{Math.abs(percent)}% of cost</span>}</p>}
        {operator && <p data-loss={split.broEarns < 0 || undefined}>{split.broEarns < 0 ? "Bro & Bro loses" : "Bro & Bro earns"}<strong>{rupee(split.broEarns)}</strong><span>{split.feesTax > 0 ? "after paying GST" : "from fees"}</span></p>}
      </div>}
    </div>
    {split && <section className="ip-card" aria-label="Where the money goes">
      <p className="ip-total"><span>Customer pays</span><strong>{rupee(split.paid)}</strong></p>
      <div className="ip-bar" aria-hidden="true">{rows.map(row => <i key={row.key} style={{ width: `${Math.max(0, row.value) / split.paid * 100}%`, background: COLORS[row.key] }} />)}</div>
      <ul>{rows.map(row => <li key={row.key} data-loss={row.loss || undefined}><i aria-hidden="true" style={{ background: COLORS[row.key] }} /><span>{row.name}</span><span>{row.loss && "−"}{rupee(row.value)}</span></li>)}</ul>
    </section>}
    {fees && <section className="ip-card" aria-label="Bro & Bro fees">
      <h3>Bro &amp; Bro fees</h3><p className="ip-small">Taken on {rupee(split.paid - split.gst)}, the price before food GST</p>
      <table><thead><tr><th scope="col">Fee</th><th scope="col">Amount</th><th scope="col">GST {percentText(terms.commissionTax)}</th><th scope="col">Total</th></tr></thead>
        <tbody>{fees.lines.map(line => <tr key={line.name}><th scope="row">{line.name}<small>{line.note}</small></th><Cell value={line.fee} percent={line.rate} /><Cell value={line.tax} percent={line.taxRate} /><Cell value={line.fee + line.tax} percent={line.rate + line.taxRate} /></tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th><Cell value={fees.total.fee} percent={fees.total.rate} /><Cell value={fees.total.tax} percent={fees.total.taxRate} /><Cell value={fees.total.fee + fees.total.tax} percent={fees.total.rate + fees.total.taxRate} /></tr></tfoot></table>
    </section>}
    {split && <p className="ip-small">{lowest !== null && <>{operator ? "Bro & Bro loses" : "You lose"} money below <b>₹{lowest}</b>. </>}Cash and wallet orders have no online payment fee.</p>}
  </div>;
}
ItemPricing.propTypes = {
  form: PropTypes.shape({ price: PropTypes.string, estimatedCost: PropTypes.string, targetProfit: PropTypes.string, autoPrice: PropTypes.bool }).isRequired,
  onPrice: PropTypes.func.isRequired, onCost: PropTypes.func.isRequired, onProfit: PropTypes.func.isRequired,
  terms: PropTypes.object, gstRate: PropTypes.number, failed: PropTypes.bool,
};
