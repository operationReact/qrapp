import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { rupees } from "@/lib/expenseBills";
import { byCategory } from "@/lib/itemCosts";
import { dishNumbers, dishPay, isWaiting, needsCost, sheetChanges } from "@/lib/dishPay";
import { bulkUpdateEstimatedCosts } from "@/services/menu-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/dish-pay.css";

const PROFITS = [30, 50, 75, 100];

/** Making cost and profit for a whole menu at once, for someone who doesn't set prices. Everything changed goes to Bro & Bro together. */
export default function BulkDishPaySheet({ open, onOpenChange, items = [], dishOf }) {
  return open ? <PaySheet items={items} dishOf={dishOf} onClose={() => onOpenChange(false)} /> : null;
}
BulkDishPaySheet.propTypes = { open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired, items: PropTypes.array, dishOf: PropTypes.func.isRequired };

function PaySheet({ items, dishOf, onClose }) {
  const queryClient = useQueryClient();
  const { activeLocationId } = useActiveLocation();
  const [edits, setEdits] = useState({}), [search, setSearch] = useState("");
  // Which dishes had no cost on opening; a row must not vanish while its cost is being typed.
  const [missing] = useState(() => new Set(items.filter(item => needsCost(dishOf(item.id))).map(item => item.id)));
  const [tab, setTab] = useState(missing.size ? "missing" : "all"), [filling, setFilling] = useState(false), [leaving, setLeaving] = useState(false);
  const words = search.trim().toLowerCase();
  const shown = items.filter(item => (tab === "all" || missing.has(item.id)) && item.name?.toLowerCase().includes(words));
  const valueOf = id => ({ ...dishNumbers(dishOf(id)), ...edits[id] });
  const { updates, wrong } = sheetChanges(items, dishOf, edits);
  const change = (id, key, value) => setEdits(current => ({ ...current, [id]: { ...current[id], [key]: value } }));
  const save = useMutation({
    mutationFn: () => bulkUpdateEstimatedCosts(updates, activeLocationId),
    onSuccess: data => {
      toast.success(`${data.updated} ${data.updated === 1 ? "dish" : "dishes"} sent to Bro & Bro`);
      if (data.errors?.length) toast.error(`${data.errors.length} could not be sent. ${data.errors[0].error}`);
      queryClient.invalidateQueries({ queryKey: ["item-pricing", activeLocationId] });
      onClose();
    },
  });
  const close = () => { if (save.isPending) return; if (updates.length || wrong.length) setLeaving(true); else onClose(); };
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
            <div className="pf-chips">{PROFITS.map(profit => <button key={profit} type="button" className="pf-chip" onClick={() => { setEdits(current => ({ ...current, ...Object.fromEntries(shown.map(({ id }) => [id, { ...current[id], targetProfit: String(profit) }])) })); setFilling(false); }}>{profit}%</button>)}<button type="button" className="pf-chip" onClick={() => setFilling(false)}>Not now</button></div></div>
          : <button type="button" className="kh-link" style={{ paddingBottom: 0 }} onClick={() => setFilling(true)}>Set one profit for all of these</button>)}
      </div>
      <div className="pf-body">
        {shown.length === 0 ? <p className="kh-empty">{words ? "No dish has that name." : <><b>Every dish has a cost</b>Open All to change one.</>}</p>
          : <div className="dp-heads" aria-hidden="true"><span /><span>Making cost</span><span>Profit</span></div>}
        {byCategory(shown).map(group => <section key={group.name}>
          <h3 className="as-group">{group.name}</h3>
          <ul className="as-list">{group.rows.map(({ id, name }) => {
            const value = valueOf(id), dish = dishOf(id), pay = dishPay(dish, value.estimatedCost, value.targetProfit);
            return <li key={id} className="as-edit dp-row">
              <span className="kh-main as-wrap"><span className="kh-name">{name}</span>
                <span className={`kh-sub ${wrong.includes(id) ? "as-lossy" : ""}`}>{wrong.includes(id) ? "Needs a cost and a profit" : !pay ? "Not set yet" : pay.exact ? `You receive ${rupees(pay.receives)}` : isWaiting(dish) && !edits[id] ? `${rupees(pay.receives)}, being checked` : `We aim for ${rupees(pay.receives)}`}</span></span>
              <span className="pf-money pf-pre"><i>₹</i><input data-pay aria-label={`Making cost of ${name}`} type="number" inputMode="decimal" enterKeyHint="next" min="0" step="any" placeholder="Cost" value={value.estimatedCost} onChange={e => change(id, "estimatedCost", e.target.value)} onKeyDown={next} /></span>
              <span className="dp-pct"><input data-pay aria-label={`Profit on ${name}, %`} type="number" inputMode="decimal" enterKeyHint="next" min="0" max="1000" step="any" placeholder="50" value={value.targetProfit} onChange={e => change(id, "targetProfit", e.target.value)} onKeyDown={next} /><i>%</i></span>
            </li>;
          })}</ul>
        </section>)}
      </div>
      {save.isError && <p role="alert" className="iv-alert">Nothing was sent. Check your connection and try again.</p>}
      {leaving
        ? <footer className="iv-foot" role="alertdialog" aria-label="Leave without sending?"><div><b>Leave without sending?</b></div><button type="button" className="kh-btn kh-danger" onClick={onClose}>Leave</button><button type="button" className="kh-btn" autoFocus onClick={() => setLeaving(false)}>Stay</button></footer>
        : <footer className="iv-foot"><div aria-live="polite"><b>{updates.length ? `${updates.length} changed` : "No changes yet"}</b>{wrong.length > 0 && <span className="as-lossy">{wrong.length} not finished</span>}</div>
          <button type="button" className="kh-btn kh-go" style={{ flex: "none" }} disabled={!updates.length || wrong.length > 0 || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Sending…" : "Send to Bro & Bro"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
PaySheet.propTypes = { items: PropTypes.array.isRequired, dishOf: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
