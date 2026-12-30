import PropTypes from "prop-types";
import { feeLines, percentText } from "@/lib/itemPricing";
import { rupee } from "@/lib/priceRows";

const Cell = ({ value, percent }) => <td>{rupee(value)}<small>{percentText(percent)}</small></td>;
Cell.propTypes = { value: PropTypes.number.isRequired, percent: PropTypes.number.isRequired };

/** Bro & Bro's two fees with the GST on each, in rupees and as a % of the price before food GST. */
export default function FeesTable({ split, terms }) {
  const fees = feeLines(split, terms);
  return <>
      <h3>Bro &amp; Bro fees</h3><p className="ip-small">Every % here is of {rupee(split.paid - split.gst)}, the selling price before food GST. The GST column is {percentText(terms.commissionTax)} of the fee.</p>
      <table><thead><tr><th scope="col">Fee</th><th scope="col">Amount</th><th scope="col">GST on it</th><th scope="col">Total</th></tr></thead>
        <tbody>{fees.lines.map(line => <tr key={line.name}><th scope="row">{line.name}<small>{line.note}</small></th><Cell value={line.fee} percent={line.rate} /><Cell value={line.tax} percent={line.taxRate} /><Cell value={line.fee + line.tax} percent={line.rate + line.taxRate} /></tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th><Cell value={fees.total.fee} percent={fees.total.rate} /><Cell value={fees.total.tax} percent={fees.total.taxRate} /><Cell value={fees.total.fee + fees.total.tax} percent={fees.total.rate + fees.total.taxRate} /></tr></tfoot></table>
  </>;
}
FeesTable.propTypes = { split: PropTypes.object.isRequired, terms: PropTypes.object.isRequired };
