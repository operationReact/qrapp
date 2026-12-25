import PropTypes from "prop-types";
import { autoPrice, isVendor, percentText, splitPrice } from "@/lib/itemPricing";
import "@/styles/item-pricing.css";

const rupee = value => `₹${Math.abs(Number(value)).toFixed(2)}`;
const COLORS = { vendor: "#1d6f5c", bro: "#9f1b32", gst: "#e3a63a", gateway: "#7c8fb0" };

/** The four parties a price is shared between, biggest first, with the charges behind each amount. */
function groupsOf(split, terms, gstRate) {
  const vendor = isVendor(terms), known = split.profit !== null, loss = known && split.profit < 0;
  const kept = known ? [["Food cost", split.cost], [loss ? "Loss" : "Profit", split.profit, loss]] : [["Food cost and profit", split.left]];
  const groups = [{ key: vendor ? "vendor" : "bro", name: vendor ? "Vendor receives" : "Bro & Bro keeps", value: split.left, lines: kept }];
  if (vendor) groups.push({ key: "bro", name: "Bro & Bro earns", value: split.fees, lines: [[`Platform fee, ${percentText(terms.platformFee)}`, split.platformFee], [`Revenue share, ${percentText(terms.revenueShare)}`, split.revenueShare]] });
  const taxes = [[`GST on food, ${percentText(gstRate)}`, split.gst]];
  if (split.feesTax > 0) taxes.push([`GST on Bro & Bro's fees, ${percentText(terms.commissionTax)}`, split.feesTax]);
  groups.push({ key: "gst", name: "Government", value: split.gst + split.feesTax, lines: taxes });
  groups.push({ key: "gateway", name: "Payment gateway", value: split.gateway, lines: [[`Gateway fee, ${percentText(terms.gatewayFee)}`, split.gatewayFee], [`GST on that fee, ${percentText(terms.gatewayTax)}`, split.gatewayTax]] });
  return groups;
}

export default function ItemPricing({ form, onPrice, onCost, onProfit, onAuto, terms, gstRate, failed }) {
  const vendor = isVendor(terms), split = splitPrice(form.price, form.estimatedCost, gstRate, terms);
  const suggested = autoPrice(form.estimatedCost, form.targetProfit, gstRate, terms), lowest = autoPrice(form.estimatedCost, 0, gstRate, terms);
  const loss = split?.profit < 0;
  return <div className="ip" data-testid="item-pricing">
    {terms && <p className="ip-who">{terms.operatingModel
      ? <strong>{vendor ? "Vendor operated" : "Self-operated by Bro & Bro"}</strong> : <strong>Location type not set</strong>}{vendor && <span>{terms.operatorName}</span>}</p>}
    {failed && <p className="ip-note" role="status">The charges could not be loaded, so the price can't be worked out for you. You can still type it.</p>}
    {terms && !terms.operatingModel && <p className="ip-note" role="status">Choose self-operated or vendor operated for this location in Food Court Operators, Locations. Until then, no platform fee or revenue share is counted.</p>}
    <div className="ip-pair">
      <label>Estimated cost (₹)<input type="number" inputMode="decimal" min="0" step="0.01" placeholder="35" value={form.estimatedCost} onChange={onCost} /></label>
      {terms && <label>{vendor ? "Vendor profit" : "Profit"} (% of cost)<input type="number" inputMode="decimal" min="0" max="1000" step="0.01" placeholder="50" value={form.targetProfit} onChange={onProfit} /></label>}
    </div>
    <div className="ip-sell">
      <div className="ip-sell-head"><label htmlFor="ip-price">Selling price (₹)</label>{form.price !== "" && terms && <span className="ip-chip" data-edited={!form.autoPrice}>{form.autoPrice ? "Auto" : "Typed"}</span>}</div>
      <input id="ip-price" type="number" inputMode="decimal" min="0" step="0.01" placeholder="69" value={form.price} onChange={onPrice} />
      {terms && <div className="ip-hint">{form.autoPrice ? <span>Worked out from cost, profit and all charges. Type here to set your own price.</span>
        : suggested !== null ? <><span>Auto price is ₹{suggested}</span><button type="button" onClick={onAuto}>Use auto price</button></>
          : <span>Enter the cost and profit % to have the price worked out.</span>}</div>}
    </div>
    {lowest !== null && <p className="ip-low"><span>Lowest price without a loss</span><strong>₹{lowest}</strong></p>}
    {split && <>
      <div className="ip-tiles">
        <div className="ip-tile" data-who={vendor ? "vendor" : "bro"} data-loss={loss}>{vendor ? (loss ? "Vendor loses" : "Vendor profit") : (loss ? "Bro & Bro loses" : "Bro & Bro profit")}<strong>{split.profit === null ? "Add cost" : rupee(split.profit)}</strong>per item</div>
        {vendor && <div className="ip-tile" data-who="bro">Bro &amp; Bro earns<strong>{rupee(split.fees)}</strong>per item</div>}
      </div>
      <section aria-label="Where the money goes">
        <p className="ip-total"><span>Customer pays</span><strong>{rupee(split.paid)}</strong></p>
        <div className="ip-bar" aria-hidden="true">{groupsOf(split, terms, gstRate).map(g => <i key={g.key} style={{ width: `${Math.max(0, g.value) / split.paid * 100}%`, background: COLORS[g.key] }} />)}</div>
        {groupsOf(split, terms, gstRate).map(g => <div key={g.key} className="ip-group">
          <p className="ip-row"><i aria-hidden="true" style={{ background: COLORS[g.key] }} /><span>{g.name}</span><span>{rupee(g.value)}</span></p>
          {g.lines.map(([name, value, bad]) => <p key={name} className="ip-line" data-loss={Boolean(bad)}><span>{name}</span><span>{rupee(value)}</span></p>)}
        </div>)}
        <p className="ip-hint">For online payments. Cash and wallet orders have no gateway fee.</p>
      </section>
    </>}
  </div>;
}
ItemPricing.propTypes = {
  form: PropTypes.shape({ price: PropTypes.string, estimatedCost: PropTypes.string, targetProfit: PropTypes.string, autoPrice: PropTypes.bool }).isRequired,
  onPrice: PropTypes.func.isRequired, onCost: PropTypes.func.isRequired, onProfit: PropTypes.func.isRequired, onAuto: PropTypes.func.isRequired,
  terms: PropTypes.object, gstRate: PropTypes.number, failed: PropTypes.bool,
};
