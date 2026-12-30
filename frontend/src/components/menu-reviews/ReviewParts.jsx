import PropTypes from "prop-types";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { dayText, ITEM_STATUS, money, operatorPaid } from "@/lib/menuReviews";

export function Sheet({ title, busy, onClose, children }) {
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mr-sheet sm:max-w-md" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">{title}</DialogTitle></header>{children}
    </DialogContent>
  </Dialog>;
}
Sheet.propTypes = { title: PropTypes.string.isRequired, busy: PropTypes.bool, onClose: PropTypes.func.isRequired, children: PropTypes.node };

/** What the operator is paid for each one sold: the only sum they need. At a food court of our own (`own`) nobody is paid out, so it is only the sum. */
export function Payout({ cost, profit, approved, own }) {
  const paid = operatorPaid(cost, profit);
  return <div className="mr-pay" aria-live="polite">
    <p>{own ? "Cost and profit together" : approved ? "You receive" : "You'll receive"}</p><strong>{paid === null ? "₹0" : money(paid)}</strong><span>for each one sold{!own && ", after all deductions"}</span>
    <dl><div><dt>Cost to make</dt><dd>{paid === null ? "₹0" : money(cost)}</dd></div><div><dt>{own ? "Profit" : "Your profit"}{paid !== null && `, ${Number(profit)}% of cost`}</dt><dd>{paid === null ? "₹0" : money(paid - Number(cost))}</dd></div></dl>
    {!own && <small>Bro &amp; Bro pays all other charges and fees.</small>}
  </div>;
}
Payout.propTypes = { cost: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), profit: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), approved: PropTypes.bool, own: PropTypes.bool };

export function Status({ of, theirs }) { return <em className="mr-status" data-status={of}>{ITEM_STATUS[of][theirs ? "theirs" : "ours"]}</em>; }
Status.propTypes = { of: PropTypes.string.isRequired, theirs: PropTypes.bool };

/** What both sides said about an item, oldest first. `mine` is the operator's side of the screen. */
export function Talk({ messages, mine, them = "Operator" }) {
  if (!messages.length) return null;
  return <ol className="mr-talk" aria-label="Messages">{messages.map((message, n) => <li key={n} className={message.fromOperator === Boolean(mine) ? "is-mine" : ""}>
    <b>{message.fromOperator ? (mine ? "You" : them) : (mine ? "Bro & Bro" : "You")}<time>{dayText(message.at)}</time></b>
    {(message.cost != null || message.profitPercent != null) && <span>{[message.cost != null && `Cost ${money(message.cost)}`, message.profitPercent != null && `${message.cost != null ? "profit" : "Profit"} ${Number(message.profitPercent)}% of cost`].filter(Boolean).join(", ")}</span>}
    {message.body && <p>{message.body}</p>}
  </li>)}</ol>;
}
Talk.propTypes = { messages: PropTypes.array.isRequired, mine: PropTypes.bool, them: PropTypes.string };

export function Numbers({ cost, profit, onCost, onProfit }) {
  return <div className="mr-two">
    <label className="kh-field">Cost to make (₹)<input type="number" inputMode="decimal" min="0" step="any" value={cost} onChange={e => onCost(e.target.value)} /></label>
    <label className="kh-field">Profit you expect (% of cost)<input type="number" inputMode="decimal" min="0" step="any" value={profit} onChange={e => onProfit(e.target.value)} /></label>
  </div>;
}
Numbers.propTypes = { cost: PropTypes.string.isRequired, profit: PropTypes.string.isRequired, onCost: PropTypes.func.isRequired, onProfit: PropTypes.func.isRequired };
