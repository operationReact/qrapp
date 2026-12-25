import PropTypes from "prop-types";
import { autoPrice, isVendor, percentText, profitOnCost, splitPrice } from "@/lib/itemPricing";
import "@/styles/item-pricing.css";

const rupee = value => `₹${Math.abs(Number(value)).toFixed(2)}`;
const short = value => `₹${Number(value).toFixed(2).replace(/\.00$/, "")}`;
const COLORS = { cost: "#a89f97", gst: "#e3a63a", gateway: "#7c8fb0", fees: "#9f1b32", profit: "#1d6f5c" };

/** Where every rupee of the price goes, one row each. The rows add up to the price. */
function rowsOf(split, terms, gstRate) {
  const vendor = isVendor(terms), loss = split.profit < 0;
  return [
    split.profit !== null && { key: "cost", name: "Cost to make", value: split.cost },
    { key: "gst", name: split.feesTax > 0 ? `GST: food ${percentText(gstRate)}, fees ${percentText(terms.commissionTax)}` : `GST, ${percentText(gstRate)}`, value: split.gst + split.feesTax },
    { key: "gateway", name: `Online payment fee, ${percentText(terms.gatewayFee)} + GST`, value: split.gateway },
    vendor && { key: "fees", name: `Bro & Bro fees, ${percentText(terms.platformFee)} + ${percentText(terms.revenueShare)}`, value: split.fees },
    split.profit === null ? { key: "profit", name: "Left for cost and profit", value: split.left }
      : { key: "profit", name: vendor ? (loss ? "Vendor's loss" : "Vendor's profit") : (loss ? "Your loss" : "Your profit"), value: split.profit, loss },
  ].filter(Boolean);
}

/** The price of one dish on one screen: what it costs, the profit wanted, the price, and what is really earned. */
export default function ItemPricing({ form, onPrice, onCost, onProfit, onAuto, terms, gstRate, failed }) {
  const vendor = isVendor(terms), split = splitPrice(form.price, form.estimatedCost, gstRate, terms);
  const suggested = autoPrice(form.estimatedCost, form.targetProfit, gstRate, terms), lowest = autoPrice(form.estimatedCost, 0, gstRate, terms);
  const rows = split ? rowsOf(split, terms, gstRate) : [], loss = split?.profit < 0, percent = split?.profit == null ? null : profitOnCost(split.profit, split.cost);
  const wanted = suggested !== null ? Number(form.estimatedCost) * Number(form.targetProfit) / 100 : null;
  return <div className="ip" data-testid="item-pricing">
    {terms && <p className="ip-who">{terms.operatingModel ? <strong>{vendor ? "Vendor operated" : "Self-operated by Bro & Bro"}</strong> : <strong>Location type not set</strong>}{vendor && <span>{terms.operatorName}</span>}</p>}
    {failed && <p className="ip-note" role="status">The charges could not be loaded, so the price can't be worked out for you. You can still type it.</p>}
    {terms && !terms.operatingModel && <p className="ip-note" role="status">Choose self-operated or vendor operated for this location in Food Court Operators, Locations. Until then, no platform fee or revenue share is counted.</p>}
    <div className="ip-pair">
      <label>Cost to make one<span className="ip-box"><i aria-hidden="true">₹</i><input aria-label="Cost to make one, in rupees" type="number" inputMode="decimal" min="0" step="0.01" placeholder="50" value={form.estimatedCost} onChange={onCost} /></span></label>
      {terms && <label>{vendor ? "Profit for the vendor" : "Profit you want"}<span className="ip-box"><input aria-label={`${vendor ? "Profit for the vendor" : "Profit you want"}, percent of cost`} type="number" inputMode="decimal" min="0" max="1000" step="0.01" placeholder="50" value={form.targetProfit} onChange={onProfit} /><i aria-hidden="true">%</i></span></label>}
    </div>
    {terms && <p className="ip-why">{wanted !== null ? <>{percentText(form.targetProfit)} of {short(form.estimatedCost)} is <b>{short(wanted)} profit</b> on each one.</> : "Enter both, and the selling price is worked out for you."}</p>}
    <div className="ip-sell">
      <div><label htmlFor="ip-price">Selling price</label>
        {terms && form.price !== "" && (form.autoPrice ? <span>Worked out for you</span>
          : suggested !== null && String(suggested) !== String(form.price) ? <button type="button" onClick={onAuto}>Use ₹{suggested} instead</button> : <span>Set by you</span>)}</div>
      <span className="ip-box"><i aria-hidden="true">₹</i><input id="ip-price" type="number" inputMode="decimal" min="0" step="0.01" placeholder="81" value={form.price} onChange={onPrice} /></span>
    </div>
    {split && <>
      <div className="ip-earn" data-loss={loss || undefined}>
        <p>{vendor ? (loss ? "Vendor loses" : "Vendor earns") : (loss ? "You lose" : "You earn")}<strong>{split.profit === null ? "Add the cost" : rupee(split.profit)}</strong>{percent !== null && <span>{Math.abs(percent)}% of cost</span>}</p>
        {vendor && <p>You earn<strong>{rupee(split.fees)}</strong><span>from fees</span></p>}
      </div>
      <section aria-label="Where the money goes">
        <p className="ip-total"><span>Customer pays</span><strong>{rupee(split.paid)}</strong></p>
        <div className="ip-bar" aria-hidden="true">{rows.map(row => <i key={row.key} style={{ width: `${Math.max(0, row.value) / split.paid * 100}%`, background: COLORS[row.key] }} />)}</div>
        <ul>{rows.map(row => <li key={row.key} data-key={row.key} data-loss={row.loss || undefined}><i aria-hidden="true" style={{ background: COLORS[row.key] }} /><span>{row.name}</span><span>{row.loss && "−"}{rupee(row.value)}</span></li>)}</ul>
      </section>
      <p className="ip-low">{lowest !== null && <>{vendor ? "The vendor loses" : "You lose"} money below <b>₹{lowest}</b>. </>}Cash and wallet have no payment fee.</p>
    </>}
  </div>;
}
ItemPricing.propTypes = {
  form: PropTypes.shape({ price: PropTypes.string, estimatedCost: PropTypes.string, targetProfit: PropTypes.string, autoPrice: PropTypes.bool }).isRequired,
  onPrice: PropTypes.func.isRequired, onCost: PropTypes.func.isRequired, onProfit: PropTypes.func.isRequired, onAuto: PropTypes.func.isRequired,
  terms: PropTypes.object, gstRate: PropTypes.number, failed: PropTypes.bool,
};
