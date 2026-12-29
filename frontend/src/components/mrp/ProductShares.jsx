import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { exact } from "@/lib/mrpGst";
import { mrpError, packText } from "@/lib/mrpProduct";
import { rateOf, shareOk, shareSplit } from "@/lib/operatorShare";
import { getCatalogProducts, getMrpSetup, updateCatalogLocationSettings } from "@/services/mrp-product-service";
import { ProductThumb } from "./ProductPhoto";

/** The operator's part of the profit, product by product. Bro & Bro can change it at any time; the operator sees it at once. */
export default function ProductShares({ locationId, admin }) {
  const client = useQueryClient(), [typed, setTyped] = useState({}), [same, setSame] = useState("");
  const setup = useQuery({ queryKey: ["mrp-setup", locationId], queryFn: () => getMrpSetup(locationId) }), operator = setup.data?.operatingModel === "OPERATOR_MANAGED";
  const saved = useQuery({ queryKey: ["mrp-products", locationId, "shares"], queryFn: () => getCatalogProducts(locationId, true, { stockStatus: "all", sortBy: "name", page: 0, size: 1000 }), enabled: operator });
  const products = saved.data?.content || [], was = product => (product.operatorSharePercent == null ? "" : String(Number(product.operatorSharePercent))), now = product => typed[product.id] ?? was(product);
  const changed = products.filter(product => now(product) !== was(product)), ready = changed.filter(product => shareOk(now(product)) && (Number(now(product)) === 0 || Number(product.costPrice) > 0)), unset = products.filter(product => now(product) === "" && Number(product.costPrice) > 0);
  const save = useMutation({
    mutationFn: async () => { for (const product of ready) { await updateCatalogLocationSettings(product.id, locationId, { operatorSharePercent: Number(now(product)) }); setTyped(current => Object.fromEntries(Object.entries(current).filter(([id]) => id !== String(product.id)))); } return ready.length; },
    onSuccess: count => toast.success(count === 1 ? "Share saved. The operator can see it." : `${count} shares saved. The operator can see them.`),
    onSettled: () => client.invalidateQueries({ queryKey: ["mrp-products"] }),
  });
  if (setup.isPending || (operator && saved.isPending)) return <p className="kh-empty" role="status">Loading…</p>;
  if (setup.isError || saved.isError) return <p className="kh-empty" role="alert"><b>The shares couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => { setup.refetch(); saved.refetch(); }}>Try again</button></p>;
  if (!operator) return <p className="kh-empty"><b>Nothing to share here</b>Bro &amp; Bro runs this food court itself. Shares are for food courts that an operator runs.</p>;
  return <div className="ps">
    <div><h2 className="kh-h">Operator&apos;s share</h2><p className="kh-note">Part of the profit on each product. Customers can&apos;t see a new product until its share is set. The operator sees every share and every change, and each sale pays the share shown when it was sold.</p></div>
    {!products.length && <p className="kh-empty"><b>No products yet</b>Add a product first.</p>}
    {admin && unset.length > 1 && <form className="ps-same" onSubmit={event => { event.preventDefault(); if (shareOk(same)) setTyped(current => ({ ...current, ...Object.fromEntries(unset.map(product => [product.id, same.trim()])) })); }}>
      <label className="kh-field">Same share for the {unset.length} without one (%)<input type="text" inputMode="decimal" value={same} onChange={event => setSame(event.target.value)} /></label><button type="submit" className="kh-btn" disabled={!shareOk(same)}>Fill in</button></form>}
    <ul className="ps-list">{products.map(product => { const value = now(product), split = shareSplit(product.mrp, product.costPrice, value, rateOf(product)), bad = value !== "" && !shareOk(value); return <li key={product.id} data-changed={value !== was(product) || undefined}>
      <ProductThumb product={product} />
      <div className="ps-name"><b>{product.name}</b><small>{[packText(product), exact(product.mrp)].filter(Boolean).join(", ")}</small></div>
      <label><span className="kh-sr">Share of {product.name} (%)</span><input type="text" inputMode="decimal" disabled={!admin || !(split || value === "0")} aria-invalid={bad || undefined} placeholder="–" value={value} onChange={event => setTyped(current => ({ ...current, [product.id]: event.target.value.replace(/[^\d.]/g, "") }))} /><i aria-hidden="true">%</i></label>
      <p>{!split ? "Enter what you pay for it first, in Products." : bad ? "Use a number from 0 to 100." : split.profit <= 0 ? `No profit to share: you lose ${exact(-split.profit)} on each one.` : <>Profit {exact(split.profit)}{split.operator == null ? " on each one" : <>. Operator <strong>{exact(split.operator)}</strong>, you {exact(split.ours)}</>}</>}</p>
    </li>; })}</ul>
    {save.isError && <p role="alert" className="kh-error">{mrpError(save.error, "Some shares didn't save. Try again.")}</p>}
    {admin && changed.length > 0 && <div className="ps-dock"><button type="button" className="kh-btn kh-go" disabled={ready.length !== changed.length || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : ready.length !== changed.length ? "Check the marked shares" : `Save ${changed.length} ${changed.length === 1 ? "share" : "shares"}`}</button></div>}
  </div>;
}
ProductShares.propTypes = { locationId: PropTypes.string.isRequired, admin: PropTypes.bool.isRequired };
