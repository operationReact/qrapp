import PropTypes from "prop-types";
import { PARTY_GST, partyProfit, rupees } from "@/lib/partyOrders";

/** Where the customer's money goes, worked out as the numbers are typed. */
export default function PartyProfit({ price, cost, costName = "Making cost", priceName = "Customer pays" }) {
  const sum = partyProfit(price, cost), known = (value) => (value > 0 ? rupees(value) : "—"), loss = sum?.profit < 0;
  return <div className="pp" data-loss={loss || undefined} aria-live="polite" data-testid="party-profit">
    <p>{loss ? "You lose" : "You keep"}<strong>{sum ? rupees(Math.abs(sum.profit)) : "—"}</strong>{sum?.percent != null && <span>{Math.abs(sum.percent)}% of the cost</span>}</p>
    <dl><div><dt>{priceName}</dt><dd>{known(Number(price))}</dd></div><div><dt>{costName}</dt><dd>{cost == null || cost === "" ? "—" : `− ${rupees(cost)}`}</dd></div><div><dt>GST inside the price, {PARTY_GST}%</dt><dd>{sum ? `− ${rupees(sum.gst)}` : "—"}</dd></div></dl>
  </div>;
}
const number = PropTypes.oneOfType([PropTypes.number, PropTypes.string]);
PartyProfit.propTypes = { price: number, cost: number, costName: PropTypes.string, priceName: PropTypes.string };
