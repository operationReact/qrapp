import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { byCategory } from "@/lib/itemCosts";
import { askNumbers, askRows, money, operatorPaid, reviewError } from "@/lib/menuReviews";
import { MENU_REVIEW_KEYS, sendItemsForApproval } from "@/services/menu-review-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/bulk-ask.css";

const PROFITS = [30, 50, 75, 100];

/** Making cost and profit for a whole menu at once, for someone who doesn't set prices. Everything changed goes to Bro & Bro together. */
export default function BulkAskSheet({ open, onOpenChange, items = [], profitOf, own }) {
  return open ? <AskSheet items={items} profitOf={profitOf} own={own} onClose={() => onOpenChange(false)} /> : null;
}
BulkAskSheet.propTypes = { open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired, items: PropTypes.array, profitOf: PropTypes.func.isRequired, own: PropTypes.bool };

function AskSheet({ items, profitOf, own, onClose }) {
  const queryClient = useQueryClient();
  const { activeLocationId } = useActiveLocation();
  const [edits, setEdits] = useState({}), [search, setSearch] = useState("");
  // Which dishes had no cost on opening; a row must not vanish while its cost is being typed.
  const [missing] = useState(() => new Set(items.filter(item => item.estimatedCost == null).map(item => item.id)));
  const [tab, setTab] = useState(missing.size ? "missing" : "all"), [filling, setFilling] = useState(false), [leaving, setLeaving] = useState(false);
  const words = search.trim().toLowerCase();
  const shown = items.filter(item => (tab === "all" || missing.has(item.id)) && item.name?.toLowerCase().includes(words));
  const { rows, wrong } = askRows(items, profitOf, edits);
  const change = (id, key, value) => setEdits(current => ({ ...current, [id]: { ...current[id], [key]: value } }));
  const save = useMutation({
    mutationFn: () => sendItemsForApproval({ locationId: activeLocationId, fileName: "Costs and profits", rows, note: "" }),
    onSuccess: data => {
      toast.success(`${data.items} ${data.items === 1 ? "dish" : "dishes"} sent to Bro & Bro`);
      MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
      onClose();
    },
  });
  const close = () => { if (save.isPending) return; if (rows.length || wrong.length) setLeaving(true); else onClose(); };
  const next = event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const boxes = [...document.querySelectorAll("[data-pay]")];
    boxes[boxes.indexOf(event.currentTarget) + 1]?.focus();
  };
  return <Dialog open onOpenChange={o => { if (!o) close(); }}>
    <DialogContent className="kh kh-sheet pf sm:max-w-lg">
      <header className="iv-head" style={{ borderBottom: 0 }}><DialogTitle className="kh-title">Making cost and profit</DialogTitle></header>
      <div className="as-tools">
        <div className="kh-tabs" role="tablist" aria-label="Dishes">
          {[["missing", `No cost yet (${missing.size})`], ["all", `All (${items.length})`]].map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </div>
        <div className="kh-search"><MagnifyingGlassIcon /><input type="text" aria-label="Search dishes" placeholder="Search dishes" value={search} onChange={e => setSearch(e.target.value)} />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}><XIcon /></button>}</div>
        {shown.length > 1 && (filling
          ? <div className="as-fill"><p><b>Same profit for these {shown.length} dishes</b></p>
            <div className="pf-chips">{PROFITS.map(profit => <button key={profit} type="button" className="pf-chip" onClick={() => { setEdits(current => ({ ...current, ...Object.fromEntries(shown.map(({ id }) => [id, { ...current[id], profit: String(profit) }])) })); setFilling(false); }}>{profit}%</button>)}<button type="button" className="pf-chip" onClick={() => setFilling(false)}>Not now</button></div></div>
          : <button type="button" className="kh-link" style={{ paddingBottom: 0 }} onClick={() => setFilling(true)}>Set one profit for all of these</button>)}
      </div>
      <div className="pf-body">
        {!own && <p className="as-real"><b>Keep both realistic.</b> Menu prices must stay reasonable, so we return items that look too high.</p>}
        {shown.length === 0 ? <p className="kh-empty">{words ? "No dish has that name." : <><b>Every dish has a cost</b>Open All to change one.</>}</p>
          : <div className="dp-heads" aria-hidden="true"><span /><span>Making cost</span><span>Profit</span></div>}
        {byCategory(shown).map(group => <section key={group.name}>
          <h3 className="as-group">{group.name}</h3>
          <ul className="as-list">{group.rows.map(item => {
            const { id, name } = item, value = askNumbers(item, profitOf(id), edits[id]), pay = operatorPaid(value.cost, value.profit);
            return <li key={id} className="as-edit dp-row">
              <span className="kh-main as-wrap"><span className="kh-name">{name}</span>
                <span className={`kh-sub ${wrong.includes(id) ? "as-lossy" : ""}`}>{wrong.includes(id) ? "Needs a cost and a profit" : !pay ? "Not set yet" : `${own ? "Together" : "You receive"} ${money(pay)}`}</span></span>
              <span className="pf-money pf-pre"><i>₹</i><input data-pay aria-label={`Making cost of ${name}`} type="number" inputMode="decimal" enterKeyHint="next" min="0" step="any" placeholder="Cost" value={value.cost} onChange={e => change(id, "cost", e.target.value)} onKeyDown={next} /></span>
              <span className="dp-pct"><input data-pay aria-label={`Profit on ${name}, %`} type="number" inputMode="decimal" enterKeyHint="next" min="0" max="1000" step="any" placeholder="50" value={value.profit} onChange={e => change(id, "profit", e.target.value)} onKeyDown={next} /><i>%</i></span>
            </li>;
          })}</ul>
        </section>)}
      </div>
      {save.isError && <p role="alert" className="iv-alert">{reviewError(save.error, "Nothing was sent. Check your connection and try again.")}</p>}
      {leaving
        ? <footer className="iv-foot" role="alertdialog" aria-label="Leave without sending?"><div><b>Leave without sending?</b></div><button type="button" className="kh-btn kh-danger" onClick={onClose}>Leave</button><button type="button" className="kh-btn" autoFocus onClick={() => setLeaving(false)}>Stay</button></footer>
        : <footer className="iv-foot"><div aria-live="polite"><b>{rows.length ? `${rows.length} changed` : "No changes yet"}</b>{wrong.length > 0 && <span className="as-lossy">{wrong.length} not finished</span>}</div>
          <button type="button" className="kh-btn kh-go" style={{ flex: "none" }} disabled={!rows.length || wrong.length > 0 || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Sending…" : "Send to Bro & Bro"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
AskSheet.propTypes = { items: PropTypes.array.isRequired, profitOf: PropTypes.func.isRequired, own: PropTypes.bool, onClose: PropTypes.func.isRequired };
