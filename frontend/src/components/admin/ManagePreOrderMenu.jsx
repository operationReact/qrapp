import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { XIcon, MagnifyingGlassIcon, CheckIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { getOrderingAvailability, updateOrderingAvailability, updatePreOrderMealPeriodsForItems } from "@/services/menu-service";
import { getPreOrderMealPeriods } from "@/services/order-service";
import { ORDERING_MODES } from "@/lib/orderingAvailability";
import { toast } from "sonner";
import "@/styles/admin-preorders.css";

const SHORT_MODES = { REGULAR_ONLY: "Regular only", BOTH: "Regular + pre-order", PREORDER_ONLY: "Pre-order only" };
const matchesMeal = (item, id) => id === "ALL" || (id === "UNASSIGNED" ? !item.mealPeriods?.length : item.mealPeriods?.includes(id));

export default function ManagePreOrderMenu({ locationId, open, onOpenChange }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [mealFilter, setMealFilter] = useState("ALL");
  const [selected, setSelected] = useState([]);
  const [editor, setEditor] = useState(null);
  const [value, setValue] = useState(null);
  const q = useQuery({ queryKey: ["ordering-availability", locationId], queryFn: () => getOrderingAvailability(locationId), enabled: open && !!locationId });
  const periodsQ = useQuery({ queryKey: ["pre-orders", "meal-periods", locationId], queryFn: () => getPreOrderMealPeriods(locationId), enabled: open && !!locationId });
  const periods = Array.isArray(periodsQ.data) ? periodsQ.data : [];
  const items = Array.isArray(q.data) ? q.data : [];
  const matched = items.filter(i => (filter === "ALL" || i.orderingAvailability === filter) && `${i.name} ${i.category}`.toLowerCase().includes(search.trim().toLowerCase()));
  const visible = matched.filter(i => matchesMeal(i, mealFilter));
  const eligible = items.filter(i => i.orderingAvailability !== "REGULAR_ONLY" && i.mealPeriods?.length && i.available && !i.hidden).length;
  const mutation = useMutation({
    mutationFn: ({ ids, kind, value }) => kind === "mode" ? updateOrderingAvailability(locationId, ids, value) : updatePreOrderMealPeriodsForItems(locationId, ids, value),
    onSuccess: async (_, change) => {
      await Promise.all([["ordering-availability",locationId],["pre-orders"],["menu"]].map(queryKey => qc.invalidateQueries({queryKey})));
      if (change.bulk) { setEditor(null); setSelected([]); setValue(null); }
      toast.success(change.kind === "mode" ? "Ordering mode saved" : "Meal tags saved");
    },
    onError: e => toast.error(e?.response?.data?.message || "Could not save. Please try again."),
  });
  const busy = mutation.isPending;
  const toggle = id => setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : prev.length < 200 ? [...prev, id] : prev);
  const allSelected = visible.length > 0 && visible.every(i => selected.includes(i.id));
  const chooseEditor = kind => { setEditor(kind); setValue(null); };
  const toggleMeal = (item, id) => {
    const tags = item.mealPeriods ?? [];
    mutation.mutate({ ids: [item.id], kind: "meal", value: tags.includes(id) ? tags.filter(t => t !== id) : [...tags, id] });
  };
  const saveBulk = () => {
    if (editor === "meal" && value.length === 0 && !window.confirm(`Remove all meal tags from ${selected.length} selected dishes?`)) return;
    mutation.mutate({ ids: selected, kind: editor, value, bulk: true });
  };

  return <Dialog open={open} onOpenChange={next => { if (!busy) onOpenChange(next); }}>
    <DialogContent className="bb-ap-dialog bb-ap-menu" showCloseButton={false}>
      <header className="bb-ap-heading">
        <div><DialogTitle>Pre-order menu</DialogTitle><p>{items.length} dishes · {eligible} available for pre-order</p></div>
        <DialogClose className="bb-ap-icon" aria-label="Close menu" disabled={busy}><XIcon size={20}/></DialogClose>
      </header>
      <div className="bb-ap-menu-tools">
        <div className="bb-ap-search"><MagnifyingGlassIcon size={18}/><input aria-label="Search dishes" placeholder="Search dish or category" value={search} onChange={e => setSearch(e.target.value)}/>{search && <button aria-label="Clear search" onClick={() => setSearch("")}><XIcon size={16}/></button>}</div>
        <div className="bb-ap-scroll-chips" aria-label="Ordering mode filter">
          {[{value:"ALL",label:"All modes"}, ...ORDERING_MODES].map(m => <button key={m.value} aria-pressed={filter === m.value} onClick={() => setFilter(m.value)}>{m.value === "ALL" ? m.label : SHORT_MODES[m.value]} <span>{items.filter(i => m.value === "ALL" || i.orderingAvailability === m.value).length}</span></button>)}
        </div>
        <div className="bb-ap-scroll-chips bb-ap-meal-filter" aria-label="Meal filter">
          {[{id:"ALL",name:"All meals"},{id:"UNASSIGNED",name:"Unassigned"}, ...periods].map(p => <button key={p.id} aria-pressed={mealFilter === p.id} onClick={() => setMealFilter(p.id)}>{p.name} <span>{matched.filter(i => matchesMeal(i,p.id)).length}</span></button>)}
        </div>
        {periodsQ.isError && <button className="bb-ap-error" onClick={() => periodsQ.refetch()}>Meal tags unavailable. Retry</button>}
        <div className="bb-ap-selectline"><label><input type="checkbox" disabled={busy || !visible.length || !!editor} checked={allSelected} onChange={e => setSelected(prev => e.target.checked ? [...new Set([...prev,...visible.map(i=>i.id)])].slice(0,200) : prev.filter(id=>!visible.some(i=>i.id===id)))}/> Select visible</label><span>{visible.length} shown{selected.length ? ` · ${selected.length} selected` : ""}</span></div>
      </div>
      <div className="bb-ap-list">
        {q.isLoading ? <p className="bb-ap-empty">Loading menu…</p> : q.isError ? <button className="bb-ap-empty" onClick={() => q.refetch()}>Unable to load menu. Retry</button> : !visible.length ? <p className="bb-ap-empty">No matching dishes.</p> : visible.map(i => <div className="bb-ap-dish" key={i.id} data-selected={selected.includes(i.id)}>
          <input type="checkbox" aria-label={`Select ${i.name}`} checked={selected.includes(i.id)} disabled={busy || !!editor || (!selected.includes(i.id) && selected.length >= 200)} onChange={() => toggle(i.id)}/>
          <div className="bb-ap-dish-main">
            <div className="bb-ap-dish-title">{i.name}</div>
            <div className="bb-ap-dish-meta">{i.category}{(!i.available || i.hidden) && " · Unavailable"}</div>
            <div className="bb-ap-tagline">{periods.map(p => <button key={p.id} aria-label={`${i.name}: ${p.name}`} aria-pressed={!!i.mealPeriods?.includes(p.id)} disabled={busy || !!editor} onClick={() => toggleMeal(i,p.id)}>{i.mealPeriods?.includes(p.id) && <CheckIcon size={11} weight="bold"/>}{p.name}</button>)}</div>
          </div>
          <button className="bb-ap-mode" data-mode={i.orderingAvailability} disabled={busy || !!editor || selected.length > 0} onClick={() => { setSelected([i.id]); setEditor("mode"); setValue(i.orderingAvailability); }}>{SHORT_MODES[i.orderingAvailability] || "Regular only"}<SlidersHorizontalIcon size={13}/></button>
        </div>)}
      </div>
      {selected.length > 0 ? <footer className="bb-ap-bulk">
        <div className="bb-ap-bulk-heading"><strong>{selected.length} selected</strong><button disabled={busy} onClick={() => { setSelected([]); setEditor(null); setValue(null); }}>Clear selection</button></div>
        {!editor ? <div className="bb-ap-bulk-actions"><button onClick={() => chooseEditor("mode")}>Ordering mode</button><button onClick={() => chooseEditor("meal")} disabled={!periods.length}>Assign meals</button></div> : <>
          <div className="bb-ap-editor-label">{editor === "mode" ? "Set ordering mode" : "Replace meal tags"}</div>
          <div className="bb-ap-bulk-actions">{editor === "mode" ? ORDERING_MODES.map(m => <button key={m.value} aria-pressed={value === m.value} disabled={busy} onClick={() => setValue(m.value)}>{SHORT_MODES[m.value]}</button>) : periods.map(p => <button key={p.id} aria-pressed={!!value?.includes(p.id)} disabled={busy} onClick={() => setValue(prev => prev?.includes(p.id) ? prev.filter(t => t !== p.id) : [...(prev ?? []),p.id])}>{p.name}</button>)}</div>
          {editor === "meal" && <button className="bb-ap-text-button" disabled={busy} onClick={() => setValue([])}>Remove all meal tags</button>}
          <div className="bb-ap-bulk-actions"><button disabled={busy} onClick={() => { setEditor(null); setValue(null); }}>Back</button><button className="bb-ap-primary" disabled={busy || value === null} onClick={saveBulk}>{busy ? "Saving…" : editor === "meal" && value?.length === 0 ? "Remove tags" : "Apply changes"}</button></div>
        </>}
      </footer> : <footer className="bb-ap-menu-hint">Tap meal tags to assign. Select dishes for bulk changes.</footer>}
    </DialogContent>
  </Dialog>;
}
