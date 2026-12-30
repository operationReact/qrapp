import { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "@tanstack/react-router";
import { CaretLeftIcon, ListIcon, MagnifyingGlassIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { AdminLocationSelector } from "@/components/admin/AdminSidebar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { usePageColor } from "@/hooks/usePageColor";
import { dayText, ITEM_STATUS, money, operatorPaid, sliderEnd, statusText } from "@/lib/menuReviews";

const text = PropTypes.oneOfType([PropTypes.number, PropTypes.string]);

/** The page's one header: where you are, the location, the ways to add items, and the filters (`children`). It takes the place of the admin header. */
export function Head({ title, note, onBack, actions, children }) {
  const { toggleSidebar } = useSidebar();
  usePageColor("#b81838");
  return <header className="mr-head"><div className="mr-head-row">
    {onBack ? <button type="button" className="mr-ib" aria-label="All menus" onClick={onBack}><CaretLeftIcon weight="bold" /></button> : <button type="button" className="mr-ib mr-nav" aria-label="Toggle navigation" onClick={toggleSidebar}><ListIcon weight="bold" /></button>}
    <div className="mr-name" data-note={note ? true : undefined}><h1>{title}</h1>{note && <p>{note}</p>}<AdminLocationSelector variant="flat" /></div>{actions}
  </div>{children}</header>;
}
Head.propTypes = { title: PropTypes.string.isRequired, note: PropTypes.string, onBack: PropTypes.func, actions: PropTypes.node, children: PropTypes.node };

export const Upload = () => <Link to="/admin/menu-bulk-upload" className="mr-ib" aria-label="Upload Excel" title="Upload Excel"><UploadSimpleIcon weight="bold" /></Link>;

/** Filters by status. One with nothing in it is left out, unless it is the one being looked at. */
export function Tabs({ items, status, onPick, theirs, first = "ALL" }) {
  const count = key => (key === "ALL" ? items.length : items.filter(item => item.status === key).length), all = Object.keys(ITEM_STATUS), order = theirs ? ["ASKED", ...all.filter(key => key !== "ASKED")] : all, keys = first === "ALL" ? ["ALL", ...order] : [...order, "ALL"];
  return <div className="mr-tabs" role="group" aria-label="Show">{keys.filter(key => key === "ALL" || key === status || count(key)).map(key => <button key={key} type="button" aria-pressed={status === key} onClick={() => onPick(key)}>
    {key === "ALL" ? "All" : ITEM_STATUS[key][theirs ? "theirs" : "ours"]} {count(key)}</button>)}</div>;
}
Tabs.propTypes = { items: PropTypes.array.isRequired, status: PropTypes.string.isRequired, onPick: PropTypes.func.isRequired, theirs: PropTypes.bool, first: PropTypes.string };

export const Find = ({ value, onChange }) => <div className="mr-find"><MagnifyingGlassIcon weight="bold" aria-hidden="true" /><input type="search" aria-label="Search items" placeholder="Search" value={value} onChange={e => onChange(e.target.value)} /></div>;
Find.propTypes = { value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired };

/** The square every Indian menu uses: green for veg, brown for non-veg. */
export function Veg({ is }) {
  if (!is) return null;
  const veg = is === true || /^(yes|true|veg)$/i.test(is), color = veg ? "#1b7a43" : "#a3341f";
  return <svg className="mr-veg" viewBox="0 0 16 16" role="img" aria-label={veg ? "Veg" : "Non-veg"}><rect x="1" y="1" width="14" height="14" rx="3" fill="#fff" stroke={color} strokeWidth="1.8" /><circle cx="8" cy="8" r="3.5" fill={color} /></svg>;
}
Veg.propTypes = { is: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]) };

export function Sheet({ title, note, action, busy, onClose, children }) {
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mr-sheet sm:max-w-md" initialFocus={false}>
      <header className="iv-head"><div><DialogTitle className="kh-title">{title}</DialogTitle>{note && <p>{note}</p>}</div>{action}</header>{children}
    </DialogContent>
  </Dialog>;
}
Sheet.propTypes = { title: PropTypes.string.isRequired, note: PropTypes.node, action: PropTypes.node, busy: PropTypes.bool, onClose: PropTypes.func.isRequired, children: PropTypes.node };

/** What an item costs to make, and the profit on it, as one bar. */
export function CostBar({ cost, profit, own }) {
  const paid = operatorPaid(cost, profit), gain = paid === null ? 0 : paid - Number(cost);
  return <div className="mr-cost">
    <div className="mr-bar" aria-hidden="true"><i style={{ flexGrow: paid ? Number(cost) : 1, background: "#4a4340" }} /><i style={{ flexGrow: gain, background: "#f0b94a" }} /></div>
    <dl><div><dt>{own ? "Cost" : "Your cost"}</dt><dd>{paid === null ? "₹0" : money(cost)}</dd></div><div><dt>{own ? "Profit" : "Your profit"}{paid !== null && `, ${Number(profit)}% of cost`}</dt><dd>{money(gain)}</dd></div></dl>
  </div>;
}
CostBar.propTypes = { cost: text, profit: text, own: PropTypes.bool };

/** What the operator is paid for each one sold: the only sum they need. At a food court of our own (`own`) nobody is paid out, so it is only the sum. */
export function Payout({ cost, profit, approved, own }) {
  const paid = operatorPaid(cost, profit), sum = paid === null ? "₹0" : money(paid);
  return <div className="mr-pay" aria-live="polite">
    <p>{own ? "Cost and profit together" : approved ? "You receive" : "You'll receive"}<span>for each one sold{!own && ", after all deductions"}</span></p><strong key={sum}>{sum}</strong>
    <CostBar cost={cost} profit={profit} own={own} />
    {!own && <small>Bro &amp; Bro pays all other charges and fees.</small>}
  </div>;
}
Payout.propTypes = { cost: text, profit: text, approved: PropTypes.bool, own: PropTypes.bool };

export function Status({ item, theirs }) { return <em className="mr-status" data-status={item.status} data-side={theirs ? "theirs" : "ours"}><i aria-hidden="true" />{statusText(item, theirs)}</em>; }
Status.propTypes = { item: PropTypes.object.isRequired, theirs: PropTypes.bool };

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

/** One number to slide, or to tap and type, on one line. `label` names it for a screen reader. */
export function Slide({ name, note, label, unit, value, least, max, tone, onChange, children }) {
  const [end] = useState(() => max ?? sliderEnd(value, least)), top = Math.max(end, Math.ceil(Number(value) || 0)), at = Math.max(0, Number(value) || 0);
  return <div className="mr-slide" data-tone={tone} style={{ "--p": `${at / top * 100}%` }}>
    <span>{name}{note && <small>{note}</small>}</span>
    <input type="range" min="0" max={top} step="1" aria-label={`Slide ${name.toLowerCase()}`} value={at} onChange={e => onChange(e.target.value)} />
    <label>{unit === "₹" && "₹"}<input type="number" inputMode="decimal" min="0" step="any" aria-label={label} placeholder="0" value={value} style={{ width: `${Math.max(1, value.length) + .4}ch` }} onChange={e => onChange(e.target.value)} onFocus={e => e.target.select()} />{unit === "%" && "%"}</label>
    {children}
  </div>;
}
Slide.propTypes = { name: PropTypes.string.isRequired, note: PropTypes.string, label: PropTypes.string.isRequired, unit: PropTypes.oneOf(["₹", "%"]).isRequired, value: PropTypes.string.isRequired, least: PropTypes.number, max: PropTypes.number, tone: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired, children: PropTypes.node };

export function Numbers({ cost, profit, onCost, onProfit }) {
  return <div className="mr-slides">
    <Slide name="Cost to make" label="Cost to make (₹)" unit="₹" value={cost} least={100} tone="cost" onChange={onCost} />
    <Slide name="Profit" note="% of cost" label="Profit you expect (% of cost)" unit="%" value={profit} least={150} tone="profit" onChange={onProfit} />
  </div>;
}
Numbers.propTypes = { cost: PropTypes.string.isRequired, profit: PropTypes.string.isRequired, onCost: PropTypes.func.isRequired, onProfit: PropTypes.func.isRequired };
