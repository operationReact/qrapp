import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { rupees } from "@/lib/expenseBills";
import { byCategory, costText, costUpdates, fillCosts, hasCost } from "@/lib/itemCosts";
import { isVendor, profitAfterCharges } from "@/lib/itemPricing";
import { bulkUpdateEstimatedCosts } from "@/services/menu-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";

const SHARES = [30, 35, 40, 50];

/** What each dish costs to make, for a whole menu at once. Edits are kept here until they are saved together. */
export default function BulkCostEditSheet({ open, onOpenChange, items = [], pricing }) {
  return open ? <CostSheet items={items} pricing={pricing} onClose={() => onOpenChange(false)} /> : null;
}
BulkCostEditSheet.propTypes = { open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired, items: PropTypes.array, pricing: PropTypes.object.isRequired };

function CostSheet({ items, pricing, onClose }) {
  const queryClient = useQueryClient();
  const { activeLocationId } = useActiveLocation();
  const [edits, setEdits] = useState({});
  const [search, setSearch] = useState("");
  // Which dishes had no cost on opening; a row must not vanish while its cost is being typed.
  const [missing] = useState(() => new Set(items.filter(item => !hasCost(item, {})).map(item => item.id)));
  const [tab, setTab] = useState(missing.size ? "missing" : "all");
  const [filling, setFilling] = useState(false), [leaving, setLeaving] = useState(false);

  const words = search.trim().toLowerCase();
  const shown = items.filter(item => (tab === "all" || missing.has(item.id)) && item.name?.toLowerCase().includes(words));
  const updates = costUpdates(items, edits), left = items.filter(item => !hasCost(item, edits)).length;
  const emptyShown = shown.filter(item => !hasCost(item, edits) && Number(item.price) > 0).length;
  const profitFor = (item, cost) => profitAfterCharges(item.price, cost, pricing.gstRate(item.id), pricing.terms, pricing.saved(item.id)?.targetProfitPercent);
  const losses = updates.filter(update => profitFor(items.find(item => item.id === update.id), update.estimatedCost)?.amount < 0).length;
  const who = isVendor(pricing.terms) ? { keeps: "operator keeps", loses: "operator loses" } : { keeps: "you keep", loses: "you lose" };

  const save = useMutation({
    mutationFn: () => bulkUpdateEstimatedCosts(updates, activeLocationId),
    onSuccess: data => {
      toast.success(`${data.updated} ${data.updated === 1 ? "cost" : "costs"} saved`);
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      onClose();
    },
  });
  const close = () => { if (save.isPending) return; if (updates.length) setLeaving(true); else onClose(); };
  const next = event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const boxes = [...document.querySelectorAll("[data-cost]")];
    boxes[boxes.indexOf(event.currentTarget) + 1]?.focus();
  };

  return <Dialog open onOpenChange={o => { if (!o) close(); }}>
    <DialogContent className="kh kh-sheet pf sm:max-w-lg">
      <header className="iv-head" style={{ borderBottom: 0 }}><DialogTitle className="kh-title">What each dish costs you</DialogTitle></header>
      <div className="as-tools">
        <div className="kh-tabs" role="tablist" aria-label="Dishes">
          {[["missing", `No cost yet (${missing.size})`], ["all", `All (${items.length})`]].map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </div>
        <div className="kh-search"><MagnifyingGlassIcon /><input type="text" aria-label="Search dishes" placeholder="Search dishes" value={search} onChange={e => setSearch(e.target.value)} />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}><XIcon /></button>}</div>
        {emptyShown > 0 && (filling
          ? <div className="as-fill"><p><b>Fill {emptyShown} empty {emptyShown === 1 ? "cost" : "costs"}</b> with a share of the price. These are estimates; correct any you know.</p>
            <div className="pf-chips">{SHARES.map(share => <button key={share} type="button" className="pf-chip" onClick={() => { setEdits(current => fillCosts(shown, current, share)); setFilling(false); }}>{share}%</button>)}<button type="button" className="pf-chip" onClick={() => setFilling(false)}>Not now</button></div></div>
          : <button type="button" className="kh-link" style={{ paddingBottom: 0 }} onClick={() => setFilling(true)}>Fill empty costs with an estimate</button>)}
      </div>
      <div className="pf-body">
        {pricing.terms && <p className="kh-note">Profit is after GST, gateway{isVendor(pricing.terms) ? ", platform fee and revenue share" : " fee"}.</p>}
        {shown.length === 0 && <p className="kh-empty">{words ? "No dish has that name." : <><b>Every dish has a cost</b>Open All to change one.</>}</p>}
        {byCategory(shown).map(group => <section key={group.name}>
          <h3 className="as-group">{group.name}</h3>
          <ul className="as-list">{group.rows.map(item => {
            const value = costText(item, edits), profit = profitFor(item, value);
            return <li key={item.id} className="as-edit">
              <label htmlFor={`cost-${item.id}`} className="kh-main as-wrap"><span className="kh-name">{item.name}</span>
                <span className={`kh-sub ${profit?.amount < 0 ? "as-lossy" : ""}`}>Sells at {rupees(item.price)}{profit && (profit.amount < 0 ? `, ${who.loses} ${rupees(-profit.amount)}` : `, ${who.keeps} ${rupees(profit.amount)} ${profit.percent === null ? "" : ` (${profit.percent}%)`}`)}</span></label>
              <span className="pf-money pf-pre"><i>₹</i><input id={`cost-${item.id}`} data-cost type="number" inputMode="decimal" enterKeyHint="next" min="0" step="any" placeholder="Cost" className={edits[item.id] !== undefined && value !== "" ? "as-changed" : ""} value={value} onChange={e => { const { value: typed } = e.target; setEdits(current => ({ ...current, [item.id]: typed })); }} onKeyDown={next} /></span>
            </li>;
          })}</ul>
        </section>)}
      </div>
      {save.isError && <p role="alert" className="iv-alert">The costs weren't saved. Check your connection and try again.</p>}
      {leaving
        ? <footer className="iv-foot" role="alertdialog" aria-label="Leave without saving?"><div><b>Leave without saving?</b></div><button type="button" className="kh-btn kh-danger" onClick={onClose}>Leave</button><button type="button" className="kh-btn" autoFocus onClick={() => setLeaving(false)}>Stay</button></footer>
        : <footer className="iv-foot"><div aria-live="polite"><b>{updates.length ? `${updates.length} changed` : left ? `${left} still need a cost` : "All costs set"}</b>{losses > 0 && <span className="as-lossy">{losses} would sell at a loss</span>}</div>
          <button type="button" className="kh-btn kh-go" style={{ flex: "none" }} disabled={!updates.length || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save costs"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
CostSheet.propTypes = { items: PropTypes.array.isRequired, pricing: PropTypes.object.isRequired, onClose: PropTypes.func.isRequired };
