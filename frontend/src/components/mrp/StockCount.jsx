import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { atLocation, countMovement, packText } from "@/lib/mrpProduct";
import { getCatalogProducts, recordCatalogMovement } from "@/services/mrp-product-service";

async function everyProduct(locationId) {
  const rows = [];
  for (let page = 0; page < 50; page += 1) {
    const result = await getCatalogProducts(locationId, true, { page, size: 100, sortBy: "name", stockStatus: "all" });
    rows.push(...(result.content || []));
    if (result.last !== false) break;
  }
  return rows.map(product => atLocation(product, locationId)).filter(product => product.assignment && product.quantity != null);
}

/** Type what is on the shelf for every product, then save once. Only counts that differ are recorded. */
export function StockCount({ locationId, locationName, onChanged, onClose }) {
  const [counts, setCounts] = useState({}), [search, setSearch] = useState(""), [leaving, setLeaving] = useState(false), [done, setDone] = useState(0);
  const query = useQuery({ queryKey: ["mrp-products", "count", locationId], queryFn: () => everyProduct(locationId), staleTime: 0, refetchOnWindowFocus: false });
  const products = query.data ?? [], words = search.trim().toLowerCase();
  const shown = products.filter(product => `${product.name} ${product.brand || ""}`.toLowerCase().includes(words));
  const changed = products.filter(product => countMovement(product.quantity, counts[product.id] ?? "", product.assignment.locationId));

  const save = useMutation({
    mutationFn: async () => {
      // Orders may have come in while counting, so compare with the stock as it is now.
      const now = new Map((await everyProduct(locationId)).map(product => [product.id, product]));
      const failed = [];
      setDone(0);
      for (const { id, name } of changed) {
        const latest = now.get(id), movement = latest && countMovement(latest.quantity, counts[id], latest.assignment.locationId);
        try { if (movement) await recordCatalogMovement(id, movement); setCounts(current => { const next = { ...current }; delete next[id]; return next; }); } catch { failed.push(name); }
        setDone(value => value + 1);
      }
      return { failed, saved: changed.length - failed.length };
    },
    onSuccess: ({ failed, saved }) => {
      onChanged();
      if (saved) toast.success(`${saved} ${saved === 1 ? "count" : "counts"} saved`);
      if (failed.length) toast.error(`Not saved: ${failed.join(", ")}. Try again.`); else onClose();
    },
  });
  const close = () => { if (save.isPending) return; if (changed.length) setLeaving(true); else onClose(); };
  const next = e => { if (e.key !== "Enter") return; e.preventDefault(); const boxes = [...document.querySelectorAll("[data-count]")]; boxes[boxes.indexOf(e.currentTarget) + 1]?.focus(); };

  return <Dialog open onOpenChange={o => { if (!o) close(); }}>
    <DialogContent className="kh kh-sheet pf sm:max-w-lg">
      <header className="iv-head" style={{ borderBottom: 0 }}><DialogTitle className="kh-title">Count stock</DialogTitle></header>
      <div className="as-tools"><p className="kh-note">Type how many you have at {locationName}. Leave a box empty to keep its stock as it is.</p>
        <div className="kh-search"><MagnifyingGlassIcon /><input type="text" aria-label="Search products" placeholder="Search products" value={search} onChange={e => setSearch(e.target.value)} />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}><XIcon /></button>}</div></div>
      <div className="pf-body">
        {query.isPending && <p className="kh-empty" role="status">Loading…</p>}
        {query.isError && <p className="kh-empty" role="alert"><b>Products couldn't be loaded</b><button type="button" className="kh-link" onClick={() => query.refetch()}>Try again</button></p>}
        {query.isSuccess && !shown.length && <p className="kh-empty">{words ? "No product has that name." : "No products at this location yet."}</p>}
        <ul className="as-list">{shown.map(product => <li key={product.id} className="as-edit">
          <label htmlFor={`count-${product.id}`} className="kh-main as-wrap"><span className="kh-name">{product.name}</span><span className="kh-sub">{[packText(product), `${product.quantity} now`].filter(Boolean).join(", ")}</span></label>
          <input id={`count-${product.id}`} data-count type="number" inputMode="numeric" enterKeyHint="next" min="0" step="1" placeholder={String(product.quantity)} className={`as-count ${counts[product.id] ? "as-changed" : ""}`} disabled={save.isPending} value={counts[product.id] ?? ""} onChange={e => { const { value } = e.target; setCounts(current => ({ ...current, [product.id]: value })); }} onKeyDown={next} />
        </li>)}</ul>
      </div>
      {save.isError && <p role="alert" className="iv-alert">The counts weren't saved. Check your connection and try again.</p>}
      {leaving
        ? <footer className="iv-foot" role="alertdialog" aria-label="Leave without saving?"><div><b>Leave without saving?</b></div><button type="button" className="kh-btn kh-danger" onClick={onClose}>Leave</button><button type="button" className="kh-btn" autoFocus onClick={() => setLeaving(false)}>Stay</button></footer>
        : <footer className="iv-foot"><div aria-live="polite"><b>{save.isPending ? `Saving, ${done} done` : changed.length ? `${changed.length} changed` : "No changes yet"}</b></div><button type="button" className="kh-btn kh-go" style={{ flex: "none" }} disabled={!changed.length || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save counts"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
StockCount.propTypes = { locationId: PropTypes.string.isRequired, locationName: PropTypes.string, onChanged: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
