import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CaretRightIcon, SparkleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { rupees } from "@/lib/expenseBills";
import { profitOn } from "@/lib/itemCosts";
import { countMovement, mrpError, packText } from "@/lib/mrpProduct";
import { getCatalogHistory, recordCatalogMovement, setCatalogProductActive, updateCatalogLocationSettings, uploadCatalogImage } from "@/services/mrp-product-service";
import { PhotoButton, ProductThumb } from "./ProductPhoto";

const REASONS = { ADD_STOCK: ["Bought more", "Customer returned"], REDUCE_STOCK: ["Damaged", "Expired", "Used ourselves"] };
const when = date => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(date));

/** One product at one location: its stock first, then price, visibility and photo. */
export function ProductSheet({ product, locationId, locationName, onEdit, onAi, onChanged, onClose }) {
  const [panel, setPanel] = useState(null); // null | ADD_STOCK | REDUCE_STOCK | count | alert | history
  const [amount, setAmount] = useState(""), [reason, setReason] = useState("");
  const { assignment } = product, profit = profitOn(product.mrp, Number(product.costPrice) > 0 ? product.costPrice : "");
  const open = next => { setPanel(next); setReason(REASONS[next]?.[0] || ""); setAmount(next === "alert" ? String(product.alertAt) : ""); change.reset(); };

  const history = useQuery({ queryKey: ["mrp-stock-history", product.id, locationId], queryFn: () => getCatalogHistory(product.id, locationId), enabled: panel === "history" });
  const change = useMutation({ mutationFn: action => action.run(), onSuccess: (saved, action) => { onChanged(saved); setPanel(null); toast.success(action.message); } });
  const settings = payload => updateCatalogLocationSettings(product.id, assignment.locationId, payload);
  const move = payload => recordCatalogMovement(product.id, payload);

  const whole = /^\d+$/.test(amount.trim()), n = Number(amount), counted = assignment && countMovement(product.quantity, amount, assignment.locationId);
  const tooMany = panel === "REDUCE_STOCK" && whole && n > product.quantity;
  const ready = panel === "count" ? Boolean(counted) : panel === "alert" ? whole : whole && n > 0 && !tooMany && reason.trim();
  function submit(e) {
    e.preventDefault();
    if (!ready || change.isPending) return;
    if (panel === "alert") change.mutate({ run: () => settings({ lowStockThreshold: n }), message: "Warning level saved" });
    else if (panel === "count") change.mutate({ run: () => move(counted), message: `Stock is now ${n}` });
    else change.mutate({ run: () => move({ locationId: assignment.locationId, movementType: panel, quantity: n, reason: reason.trim() }), message: panel === "ADD_STOCK" ? `${n} added` : `${n} removed` });
  }
  const box = label => <label className="kh-field">{label}<input type="number" inputMode="numeric" min="0" step="1" autoFocus value={amount} onChange={e => setAmount(e.target.value)} /></label>;

  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet sm:max-w-md">
      <header className="as-top"><ProductThumb product={product} /><div style={{ minWidth: 0 }}><DialogTitle className="kh-title">{product.name}</DialogTitle><p>{[packText(product), product.categoryName].filter(Boolean).join(", ") || "No category"}</p></div></header>

      <section className="as-card" aria-label="Stock">
        <div className="as-stock"><span><b>{product.quantity ?? "–"}</b> in stock</span><span className={`as-tag ${product.stock.tone}`}>{product.stock.label}</span></div>
        {!assignment ? <p className="kh-note">This product isn't sold at {locationName} yet. Add it from Global Products.</p>
          : panel && panel !== "history" ? <form style={{ display: "grid", gap: 12 }} onSubmit={submit}>
            {box({ ADD_STOCK: "How many came in?", REDUCE_STOCK: "How many to take out?", count: "How many are on the shelf?", alert: "Warn me when stock falls to" }[panel])}
            {tooMany && <p className="pf-bad" style={{ margin: 0 }}>You only have {product.quantity}.</p>}
            {REASONS[panel] && <><div className="pf-chips" style={{ marginTop: 0 }}>{REASONS[panel].map(text => <button key={text} type="button" className="pf-chip" aria-pressed={reason === text} onClick={() => setReason(text)}>{text}</button>)}</div>
              <label className="kh-field">Reason<input type="text" maxLength={200} value={reason} onChange={e => setReason(e.target.value)} /></label></>}
            {change.isError && <p role="alert" className="kh-error">{mrpError(change.error, "That didn't save. Try again.")}</p>}
            <div className="iv-duo"><button type="button" className="kh-btn" onClick={() => open(null)}>Cancel</button><button type="submit" className="kh-btn kh-go" disabled={!ready || change.isPending}>{change.isPending ? "Saving…" : { ADD_STOCK: "Add stock", REDUCE_STOCK: "Take out", count: "Save count", alert: "Save" }[panel]}</button></div>
          </form> : <>
            <div className="iv-duo"><button type="button" className="kh-btn kh-go" onClick={() => open("ADD_STOCK")}>Add stock</button><button type="button" className="kh-btn" disabled={!product.quantity} onClick={() => open("REDUCE_STOCK")}>Take out</button></div>
            <div className="as-links"><button type="button" onClick={() => open("count")}>Correct the count<CaretRightIcon weight="bold" /></button><button type="button" onClick={() => open("alert")}>Warn me at {product.alertAt}<CaretRightIcon weight="bold" /></button><button type="button" aria-expanded={panel === "history"} onClick={() => open(panel === "history" ? null : "history")}>Stock history<CaretRightIcon weight="bold" /></button></div>
            {panel === "history" && (history.isPending ? <p className="kh-note" role="status">Loading…</p> : history.isError ? <p className="kh-error">History couldn't be loaded. <button type="button" className="kh-link" onClick={() => history.refetch()}>Try again</button></p>
              : history.data?.content?.length ? <ul className="as-jobs">{history.data.content.map(row => <li key={row.id}><span>{row.reason || "Stock changed"}{row.createdAt && <small>{when(row.createdAt)}</small>}</span><b>{row.quantityDelta > 0 ? "+" : "−"}{Math.abs(row.quantityDelta)}</b></li>)}</ul> : <p className="kh-note">Nothing has changed yet.</p>)}
          </>}
      </section>

      <section className="as-card">
        <dl className="kh-stats"><div><dt>MRP</dt><dd>{rupees(product.mrp)}</dd></div><div><dt>You pay</dt><dd>{Number(product.costPrice) > 0 ? rupees(product.costPrice) : "Not set"}</dd></div><div><dt>{profit?.amount < 0 ? "Loss" : "Profit"}</dt><dd className={profit?.amount < 0 ? "as-lossy" : ""}>{profit ? `${Math.abs(profit.percent)}%` : "–"}</dd></div></dl>
        <button type="button" className="kh-btn" style={{ width: "100%", marginTop: 14 }} disabled={!assignment} onClick={onEdit}>Edit price and details</button>
      </section>

      <section className="as-card"><h3 className="kh-h" style={{ marginBottom: 10 }}>Pack photo</h3>
        <div className="iv-duo"><PhotoButton disabled={change.isPending} onPick={file => change.mutate({ run: () => uploadCatalogImage(product.id, locationId, file), message: "Photo saved" })}>{product.imageUrl ? "Change photo" : "Add photo"}</PhotoButton><button type="button" className="kh-btn" onClick={onAi}><SparkleIcon weight="fill" />Improve with AI</button></div>
      </section>

      <section className="as-card">
        {assignment && <label className="pf-toggle"><span>Show to customers<small>At {locationName}</small></span><Switch checked={Boolean(assignment.visible)} disabled={change.isPending} onCheckedChange={visible => change.mutate({ run: () => settings({ visible }), message: visible ? "Customers can see it" : "Hidden from customers" })} /></label>}
        <label className="pf-toggle"><span>Product in use<small>{product.active ? "Turn off if you've stopped selling it" : "Turned off. Customers can't buy it"}</small></span><Switch checked={Boolean(product.active)} disabled={change.isPending} onCheckedChange={active => change.mutate({ run: () => setCatalogProductActive(product.id, active, locationId), message: active ? "Product turned on" : "Product turned off" })} /></label>
      </section>
      {change.isError && !panel && <p role="alert" className="kh-error">{mrpError(change.error, "That didn't save. Try again.")}</p>}
    </DialogContent>
  </Dialog>;
}
ProductSheet.propTypes = { product: PropTypes.object.isRequired, locationId: PropTypes.string.isRequired, locationName: PropTypes.string, onEdit: PropTypes.func.isRequired, onAi: PropTypes.func.isRequired, onChanged: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
