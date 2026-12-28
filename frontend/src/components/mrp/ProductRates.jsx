import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { CheckIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { saveMrpProductGst } from "@/services/mrp-product-service";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ProductThumb } from "@/components/mrp/ProductPhoto";
import { cleanHsn, exact, hsnOk, kindOf, mrpGstError, toDo, withoutGst } from "@/lib/mrpGst";

const describe = p => [p.brand, p.pack].filter(Boolean).join(", ");
const matches = (p, text) => [p.name, p.brand, p.pack, p.categoryName, p.hsnSac].some(value => String(value || "").toLowerCase().includes(text.trim().toLowerCase()));

export function ProductRates({ setup, locationId, onSaved }) {
  const [search, setSearch] = useState(""), [rate, setRate] = useState(null), [editing, setEditing] = useState(null);
  const groups = toDo(setup.products), done = setup.products.filter(p => !p.missing);
  const rates = setup.rates.map(r => Number(r.rate)).filter(value => done.some(p => Number(p.gstRate) === value));
  const shown = done.filter(p => (rate == null || Number(p.gstRate) === rate) && matches(p, search));
  const start = products => { const kind = kindOf(products[0]); setEditing({ products, rate: products[0].missing ? kind?.rate ?? null : Number(products[0].gstRate), hsn: products[0].hsnSac || kind?.hsn || "" }); };
  if (!setup.products.length) return <p className="kh-empty"><b>No MRP products yet</b>Add packed products first, then set their GST here.</p>;
  return <>
    {groups.length > 0 && <section aria-label="Products without a GST rate"><p className="mg-alert">{setup.products.length - done.length} of {setup.products.length} products are billed at 5% because no GST rate was chosen. Check the rate and HSN on the supplier’s bill, then save.</p>
      <ul className="mg-groups">{groups.map(group => <li key={group.key}><div className="mg-grouphead"><span><b>{group.kind?.name || "Check these one by one"}</b><small>{group.kind ? `Usually ${group.kind.rate}% GST, HSN ${group.kind.hsn}` : "We couldn’t tell what these are"}</small></span>
        {group.kind && <button type="button" className="kh-btn kh-go" onClick={() => start(group.products)}>Set {group.products.length === 1 ? "it" : `all ${group.products.length}`}</button>}</div>
        <ul className="as-cards">{group.products.map(p => <li key={p.id}><Row product={p} onOpen={() => start([p])} /></li>)}</ul></li>)}</ul></section>}
    {done.length > 0 && <section aria-label="Products with a GST rate"><h2 className="kh-h">Rates in use</h2>
      <div className="kh-search"><MagnifyingGlassIcon /><input type="text" aria-label="Search products" placeholder="Product, brand or HSN" value={search} onChange={e => setSearch(e.target.value)} />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}><XIcon /></button>}</div>
      {rates.length > 1 && <div className="as-chips mg-ratechips" role="group" aria-label="GST rate"><button type="button" className="kh-cat" aria-pressed={rate == null} onClick={() => setRate(null)}>All</button>{rates.map(value => <button key={value} type="button" className="kh-cat" aria-pressed={rate === value} onClick={() => setRate(value)}>{value}% <b>{done.filter(p => Number(p.gstRate) === value).length}</b></button>)}</div>}
      {shown.length ? <ul className="as-cards">{shown.map(p => <li key={p.id}><Row product={p} onOpen={() => start([p])} /></li>)}</ul> : <p className="kh-empty"><b>No products match</b></p>}</section>}
    {editing && <RateSheet key={editing.products.map(p => p.id).join()} editing={editing} rates={setup.rates} locationId={locationId} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onSaved(); }} />}
  </>;
}
ProductRates.propTypes = { setup: PropTypes.object.isRequired, locationId: PropTypes.string.isRequired, onSaved: PropTypes.func.isRequired };

function Row({ product: p, onOpen }) {
  return <button type="button" className="kh-row as-wrap" onClick={onOpen}><ProductThumb product={p} />
    <span className="kh-main"><span className="kh-name">{p.name}</span><span className="kh-sub">{describe(p) || p.categoryName || p.locations || "Not at any location"}</span></span>
    <span className="kh-end">{p.missing ? <span className="as-tag as-warn">Set GST</span> : <><span className="kh-amount">{Number(p.gstRate)}%</span><span className="kh-sub">HSN {p.hsnSac}</span></>}</span></button>;
}
Row.propTypes = { product: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired };

function RateSheet({ editing, rates, locationId, onClose, onSaved }) {
  const [rate, setRate] = useState(editing.rate), [hsn, setHsn] = useState(editing.hsn), [left, setLeft] = useState(() => new Set());
  const chosen = editing.products.filter(p => !left.has(p.id)), many = editing.products.length > 1, sample = chosen.find(p => Number(p.mrp) > 0);
  const profile = rates.find(r => Number(r.rate) === rate), ready = profile && hsnOk(hsn) && chosen.length > 0;
  const save = useMutation({
    mutationFn: () => saveMrpProductGst(locationId, { productIds: chosen.map(p => p.id), taxProfileId: profile.id, hsnSac: cleanHsn(hsn) }),
    onSuccess: () => { toast.success(`${chosen.length === 1 ? chosen[0].name : `${chosen.length} products`} set to ${rate}% GST`); onSaved(); },
  });
  const toggle = id => setLeft(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  const split = sample && rate != null ? withoutGst(sample.mrp, rate) : null;
  return <Dialog open onOpenChange={o => { if (!o && !save.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet mg mg-sheet sm:max-w-md">
      <DialogTitle className="kh-title">{many ? `GST for ${chosen.length} products` : editing.products[0].name}</DialogTitle>
      <form className="mg-form" onSubmit={e => { e.preventDefault(); if (ready) save.mutate(); }}>
        <fieldset className="mg-rates"><legend>GST rate on the supplier’s bill</legend>{rates.map(r => <button key={r.id} type="button" aria-pressed={Number(r.rate) === rate} onClick={() => setRate(Number(r.rate))}>{Number(r.rate)}%</button>)}</fieldset>
        <label className="kh-field">HSN code on the supplier’s bill<input inputMode="numeric" maxLength={11} autoComplete="off" placeholder="4, 6 or 8 digits" value={hsn} onChange={e => setHsn(e.target.value)} /></label>
        {split && <p className="mg-inside"><b>{sample.name}</b> at MRP {exact(sample.mrp)}: {exact(split.sales)} is the price and {exact(split.gst)} is GST. Customers still pay {exact(sample.mrp)}.</p>}
        {many && <ul className="mg-pick" aria-label="Products to change">{editing.products.map(p => <li key={p.id}><button type="button" aria-pressed={!left.has(p.id)} onClick={() => toggle(p.id)}><i aria-hidden="true">{!left.has(p.id) && <CheckIcon weight="bold" />}</i><span>{p.name}<small>{describe(p)}</small></span></button></li>)}</ul>}
        {save.isError && <p role="alert" className="kh-error">{mrpGstError(save.error)}</p>}
        <button type="submit" className="kh-btn kh-go" disabled={!ready || save.isPending}>{save.isPending ? "Saving…" : many ? `Save for ${chosen.length} products` : "Save"}</button>
        <p className="kh-note">Applies from the next order, at every location.</p>
      </form>
    </DialogContent>
  </Dialog>;
}
RateSheet.propTypes = { editing: PropTypes.object.isRequired, rates: PropTypes.array.isRequired, locationId: PropTypes.string.isRequired, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };
