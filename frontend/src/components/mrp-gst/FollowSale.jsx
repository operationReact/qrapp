import { useState } from "react";
import PropTypes from "prop-types";
import { exact, followSale } from "@/lib/mrpGst";

const START = { quantity: "24", mrp: "40", buyPrice: "34", gstRate: "40" };
const FIELDS = [["quantity", "Pieces"], ["mrp", "MRP ₹"], ["buyPrice", "You buy at ₹"]];

/** One batch followed from the supplier's bill to everyone's pocket, with the sum behind each figure. */
export function FollowSale({ seller, rates, operator, gstRates }) {
  const [batch, setBatch] = useState(START), result = followSale(batch, seller, rates, operator);
  const set = (key, value) => setBatch(current => ({ ...current, [key]: value }));
  return <section className="mg-follow" aria-label="Worked example">
    <h3>Try it with one bill</h3>
    <div className="mg-batch">{FIELDS.map(([key, label]) => <label key={key} className="kh-field">{key === "buyPrice" && seller === "OPERATOR" ? "They buy at ₹" : label}<input type="number" inputMode="decimal" min="0" step="any" value={batch[key]} onChange={e => set(key, e.target.value)} /></label>)}
      <label className="kh-field">GST<select value={batch.gstRate} onChange={e => set("gstRate", e.target.value)}>{gstRates.map(rate => <option key={rate.id} value={String(Number(rate.rate))}>{Number(rate.rate)}%</option>)}</select></label></div>
    {!result ? <p className="kh-note">Enter pieces, MRP and the buying price to see the split.</p> : <>
      <Sum lines={result.settlement} name={result.settlementName} total={result.settlementTotal} />
      <Sum lines={result.gstLines} name={result.gstToPay < 0 ? `Credit left for ${result.gstOwner}` : `GST ${result.gstOwner} pays`} total={Math.abs(result.gstToPay)} quiet />
      {seller === "OPERATOR" && <p className="kh-note">Bro &amp; Bro pays the government only the {exact(result.shareTax)} GST on its share and the {exact(result.tcs)} TCS. The operator gets the TCS back in their own GST return.</p>}
    </>}
  </section>;
}
FollowSale.propTypes = { seller: PropTypes.string, rates: PropTypes.object.isRequired, operator: PropTypes.string, gstRates: PropTypes.array.isRequired };

export function Sum({ lines, name, total, quiet }) {
  return <dl className={`mg-sum ${quiet ? "mg-quiet" : ""}`}>{lines.map(line => <div key={line.name}><dt>{line.name}<small>{line.how}</small></dt><dd>{line.amount < 0 ? "− " : ""}{exact(Math.abs(line.amount))}</dd></div>)}
    <div className="mg-total"><dt>{name}</dt><dd>{total < 0 ? "− " : ""}{exact(Math.abs(total))}</dd></div></dl>;
}
Sum.propTypes = { lines: PropTypes.array.isRequired, name: PropTypes.string.isRequired, total: PropTypes.number.isRequired, quiet: PropTypes.bool };
