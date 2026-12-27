import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/services";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { quantityText, rupees } from "@/lib/expenseBills";
import { packText } from "@/lib/mrpProduct";
import { costEach, stockLines } from "@/lib/mrpGst";
import { getCatalogProducts } from "@/services/mrp-product-service";

const ERRORS = { bill_already_in_stock: "This bill’s stock was already added.", product_not_at_location: "One of these products isn’t sold at this location.", invalid_stock_lines: "Check the pieces and prices. Each product can be chosen once." };

/** After a stock bill is approved: which products came in, how many, and what each one cost. */
export function BillStock({ bill, locationId, onClose }) {
  const products = useQuery({ queryKey: ["mrp-products", String(locationId), "bill-stock"], queryFn: () => getCatalogProducts(locationId, true, { sortBy: "name", page: 0, size: 500 }).then(page => page.content || []) });
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet sm:max-w-md"><DialogTitle className="kh-title">Add this stock to the shelf</DialogTitle>
      {products.isPending ? <p className="kh-note" role="status">Finding your products…</p>
        : products.isError ? <p className="kh-error" role="alert">Products couldn’t be loaded. <button type="button" className="kh-link" onClick={() => products.refetch()}>Try again</button></p>
          : <Lines bill={bill} products={products.data} locationId={locationId} onClose={onClose} />}
    </DialogContent>
  </Dialog>;
}
BillStock.propTypes = { bill: PropTypes.object.isRequired, locationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, onClose: PropTypes.func.isRequired };

function Lines({ bill, products, locationId, onClose }) {
  const client = useQueryClient(), [lines, setLines] = useState(() => stockLines(bill, products));
  const change = (n, key, value) => setLines(all => all.map((line, k) => (k === n ? { ...line, [key]: value } : line)));
  const chosen = lines.filter(line => line.productId), costOf = line => line.cost ?? costEach(line);
  const twice = new Set(chosen.map(line => line.productId)).size !== chosen.length;
  const ready = chosen.length > 0 && !twice && chosen.every(line => /^[1-9]\d{0,4}$/.test(line.quantity) && Number(costOf(line)) > 0);
  const save = useMutation({
    mutationFn: () => apiClient.post(`/api/admin/expense-bills/${bill.id}/stock`, { lines: chosen.map(line => ({ productId: Number(line.productId), quantity: Number(line.quantity), cost: Math.round(Number(costOf(line)) * 100) / 100 })) }, { params: { locationId } }),
    onSuccess: () => { toast.success(`${chosen.length === 1 ? "1 product" : `${chosen.length} products`} added to stock`); ["mrp-products", "mrp-product-summary", "mrp-stock-history"].forEach(key => client.invalidateQueries({ queryKey: [key] })); onClose(); },
  });
  if (!products.length) return <><p className="kh-note">No MRP products are set up at this location yet. Add them under MRP Product, then use Add stock there.</p><button type="button" className="kh-btn" onClick={onClose}>Close</button></>;
  return <form className="kh-stock" onSubmit={e => { e.preventDefault(); if (ready) save.mutate(); }}>
    <p className="kh-note">Match each line to your product and count single pieces, not cases. {bill.credit ? "Cost leaves out the GST you’re claiming." : "Cost includes GST, because it isn’t being claimed."}</p>
    {lines.map((line, n) => <fieldset key={n}><legend>{line.name}<small>{quantityText(line.billed, line.unit)}</small></legend>
      <select aria-label={`Product for ${line.name}`} value={line.productId} onChange={e => change(n, "productId", e.target.value)}><option value="">Leave this out</option>{products.map(p => <option key={p.id} value={String(p.id)}>{[p.name, packText(p)].filter(Boolean).join(", ")}</option>)}</select>
      {line.productId && <div><label className="kh-field">Pieces<input type="number" inputMode="numeric" min="1" step="1" value={line.quantity} onChange={e => change(n, "quantity", e.target.value)} /></label>
        <label className="kh-field">Cost of one (₹)<input type="number" inputMode="decimal" min="0.01" step="0.01" value={line.cost ?? costEach(line) ?? ""} onChange={e => change(n, "cost", e.target.value)} /></label></div>}</fieldset>)}
    {!lines.length && <p className="kh-note">This bill has no items to match. Use Add stock under MRP Product.</p>}
    {twice && <p className="kh-error">A product is chosen twice. Put all its pieces on one line.</p>}
    {save.isError && <p role="alert" className="kh-error">{ERRORS[save.error?.response?.data?.message] || "The stock wasn’t added. Please try again."}</p>}
    <div className="kh-actions"><button type="submit" className="kh-btn kh-go" disabled={!ready || save.isPending}>{save.isPending ? "Adding…" : ready ? `Add stock worth ${rupees(chosen.reduce((sum, line) => sum + Number(line.quantity) * Number(costOf(line)), 0))}` : "Add stock"}</button><button type="button" className="kh-btn" onClick={onClose}>Not now</button></div>
  </form>;
}
Lines.propTypes = { bill: PropTypes.object.isRequired, products: PropTypes.array.isRequired, locationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, onClose: PropTypes.func.isRequired };
