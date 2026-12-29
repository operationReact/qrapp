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

/** What the operator is paid for each one sold: the only sum they need. */
export function Payout({ cost, profit, approved, price }) {
  const paid = operatorPaid(cost, profit);
  return <div className="mr-pay" aria-live="polite">
    <p>{approved ? "You receive" : "You'll receive"}</p><strong>{paid === null ? "₹0" : money(paid)}</strong><span>for each one sold, after all deductions</span>
    <dl><div><dt>Cost to make</dt><dd>{paid === null ? "₹0" : money(cost)}</dd></div><div><dt>Your profit{paid !== null && `, ${Number(profit)}%`}</dt><dd>{paid === null ? "₹0" : money(paid - Number(cost))}</dd></div><div><dt>Selling price</dt><dd>{price == null ? "Set by Bro & Bro" : money(price)}</dd></div></dl>
    <small>Bro &amp; Bro pays all other charges and fees.</small>
  </div>;
}
Payout.propTypes = { cost: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), profit: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), approved: PropTypes.bool, price: PropTypes.number };

export function Status({ of, theirs }) { return <em className="mr-status" data-status={of}>{ITEM_STATUS[of][theirs ? "theirs" : "ours"]}</em>; }
Status.propTypes = { of: PropTypes.string.isRequired, theirs: PropTypes.bool };

/** What both sides said about an item, oldest first. `mine` is the operator's side of the screen. */
export function Talk({ messages, mine }) {
  if (!messages.length) return null;
  return <ol className="mr-talk" aria-label="Messages">{messages.map((message, n) => <li key={n} className={message.fromOperator === Boolean(mine) ? "is-mine" : ""}>
    <b>{message.fromOperator ? (mine ? "You" : "Operator") : (mine ? "Bro & Bro" : "You")}<time>{dayText(message.at)}</time></b>
    {(message.cost != null || message.profitPercent != null) && <span>{[message.cost != null && `Cost ${money(message.cost)}`, message.profitPercent != null && `${message.cost != null ? "profit" : "Profit"} ${Number(message.profitPercent)}%`].filter(Boolean).join(", ")}</span>}
    {message.body && <p>{message.body}</p>}
  </li>)}</ol>;
}
Talk.propTypes = { messages: PropTypes.array.isRequired, mine: PropTypes.bool };

export function Numbers({ cost, profit, onCost, onProfit }) {
  return <div className="mr-two">
    <label className="kh-field">Cost to make (₹)<input type="number" inputMode="decimal" min="0" step="any" value={cost} onChange={e => onCost(e.target.value)} /></label>
    <label className="kh-field">Profit you expect (%)<input type="number" inputMode="decimal" min="0" step="any" value={profit} onChange={e => onProfit(e.target.value)} /></label>
  </div>;
}
Numbers.propTypes = { cost: PropTypes.string.isRequired, profit: PropTypes.string.isRequired, onCost: PropTypes.func.isRequired, onProfit: PropTypes.func.isRequired };
