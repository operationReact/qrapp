import { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { CameraIcon, CaretDownIcon, PlusIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { itemBody, itemForm, itemProblem, splitSale, suggestedPrice } from "@/lib/exclusiveMenu";
import { exclusiveError, saveExclusiveItem, showExclusiveItem } from "@/services/exclusive-menu-service";
import { uploadCatalogImage } from "@/services/mrp-product-service";
import { Choice, Field, Photo, Sheet, Split, Tick, Undo, digits, money, useMenuChange } from "./Parts";
import SupplierSheet from "./SupplierSheet";

/** One of our own products: what it costs, what we want to earn, what the operator gets, and so its price. */
export default function ItemSheet({ menu, item, locationId, onClose, onStock }) {
  const [form, setForm] = useState(() => itemForm(item, menu.suppliers.length === 1 ? menu.suppliers[0].id : null)), [tried, setTried] = useState(false), [file, setFile] = useState(null), [adding, setAdding] = useState(false), [ownPrice, setOwnPrice] = useState(() => itemForm(item).price !== "");
  const picture = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture); }, [picture]);
  const change = patch => setForm(old => ({ ...old, ...patch })), text = key => ({ value: form[key], onChange: event => change({ [key]: event.target.value }) }), number = key => ({ inputMode: "decimal", value: form[key], onChange: event => change({ [key]: digits(event.target.value) }) });
  const auto = suggestedPrice(form.cost, form.profitPercent, form.gstRate, form.printedMrp, menu), price = ownPrice && form.price ? form.price : auto;
  const split = splitSale(price, form.cost, form.gstRate, menu.operatorRun ? form.sharePercent : null, menu), problem = itemProblem(form, menu.operatorRun, menu), wrong = key => (tried && problem?.field === key ? problem.message : undefined);
  const save = useMenuChange(locationId, {
    mutationFn: async () => {
      const { productId } = await saveExclusiveItem(locationId, itemBody({ ...form, price: ownPrice ? form.price : "" }, item?.productId));
      // It's saved by now, so a photo that fails must not look like a failed item.
      if (file) try { await uploadCatalogImage(productId, locationId, file); } catch { toast.warning("The item is saved, but its photo didn't upload. Open it and add the photo again."); }
    },
    onSuccess: () => { toast.success(item ? "Saved" : `${form.name.trim()} is on the menu`); onClose(); },
  });
  const submit = event => {
    event.preventDefault(); setTried(true);
    if (!problem) { save.mutate(); return; }
    const details = document.getElementById("xm-more"), input = document.getElementById(`xm-${problem.field}`);
    if (details?.contains(input)) details.open = true;
    input?.focus();
  };
  return <><Sheet title={item ? item.name : "Add an exclusive item"} note={item ? [item.supplierName, `${item.stock ?? 0} in stock`].filter(Boolean).join(", ") : "Something Bro & Bro buys and sells here itself."} onClose={onClose} busy={save.isPending}>
    <form noValidate onSubmit={submit}>
      <div className="xm-body">
        <div className="xm-top"><label className="xm-pick"><Photo item={item} src={picture} /><b><CameraIcon weight="fill" aria-hidden="true" /></b><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Photo" onChange={event => setFile(event.target.files[0] || null)} /></label>
          <Field label="Item name" id="xm-name" maxLength={200} error={wrong("name")} {...text("name")} /></div>
        <div className="xm-grid">
          <Field label="Brand" maxLength={120} list="xm-brands" {...text("brand")} /><Field label="Pack size" maxLength={120} placeholder="250 g" {...text("pack")} />
          <Field label="Category" id="xm-category" maxLength={80} list="xm-categories" error={wrong("category")} {...text("category")} />
          <div className="xm-field"><span>Food type</span><Choice label="Food type" value={form.isVeg} options={[[true, "Veg"], [false, "Non-veg"]]} onChange={isVeg => change({ isVeg })} /></div>
          <Field label="Bought from" wide><span className="xm-input"><select value={form.supplierId} onChange={event => change({ supplierId: event.target.value })}><option value="">Choose a supplier</option>{menu.suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select><button type="button" onClick={() => setAdding(true)}><PlusIcon weight="bold" />New</button></span></Field>
        </div>
        <datalist id="xm-brands">{[...new Set(menu.items.map(row => row.brand).filter(Boolean))].map(name => <option key={name} value={name} />)}</datalist><datalist id="xm-categories">{menu.categories.map(name => <option key={name} value={name} />)}</datalist>
        <section className="xm-money" aria-label="Price">
          <div className="xm-three" data-two={!menu.operatorRun || undefined}><Field label="Cost" id="xm-cost" prefix="₹" error={wrong("cost")} {...number("cost")} /><Field label="Profit" id="xm-profitPercent" suffix="%" hint="of the cost" error={wrong("profitPercent")} {...number("profitPercent")} />{menu.operatorRun && <Field label="Operator's share" id="xm-sharePercent" suffix="%" hint="of price less GST and cost" error={wrong("sharePercent")} {...number("sharePercent")} />}</div>
          <div className="xm-price" aria-live="polite"><span><small>Selling price</small><strong>{price ? money(price) : "—"}</strong></span><button type="button" onClick={() => { if (!ownPrice) change({ price: auto ? String(auto) : "" }); setOwnPrice(!ownPrice); }}>{ownPrice ? "Work it out for me" : "Set my own"}</button></div>
          {ownPrice && <Field label="Your price" id="xm-price" prefix="₹" error={wrong("price")} hint={auto ? `${money(auto)} gives the profit you want.` : undefined} {...number("price")} />}
          {split ? <Split split={split} /> : <p className="xm-soft">Enter the cost and the profit. You&apos;ll see who gets what from each sale.</p>}
          {split?.ours < 0 && <p role="alert" className="xm-wrong">You&apos;d lose {money(-split.ours)} on each one.</p>}
          {menu.operatorRun && split?.operator != null && split.ours >= 0 && <p className="xm-soft">{menu.operatorName || "The operator"} gets {money(split.operator)} for each one sold, and sees it before customers can buy.</p>}
        </section>
        <details id="xm-more" className="xm-more"><summary>GST, stock and more<CaretDownIcon weight="bold" aria-hidden="true" /></summary><div className="xm-grid">
          <div className="xm-field" data-wide><span>GST on this item</span><Choice label="GST" value={form.gstRate} options={[["0", "0%"], ["5", "5%"], ["18", "18%"], ["40", "40%"]]} onChange={gstRate => change({ gstRate })} /></div>
          <Field label="HSN code" id="xm-hsn" inputMode="numeric" maxLength={11} hint="On the supplier's bill" error={wrong("hsn")} {...text("hsn")} /><Field label="Price on the pack" prefix="₹" hint="You can't sell above it" {...number("printedMrp")} />
          {!item && <Field label="Stock you have now" inputMode="numeric" value={form.openingStock} placeholder="0" hint="Leave empty if you'll add its bill" onChange={event => change({ openingStock: event.target.value.replace(/\D/g, "") })} />}
          <Field label="Warn me at" inputMode="numeric" value={form.lowStockAt} suffix="left" onChange={event => change({ lowStockAt: event.target.value.replace(/\D/g, "") })} />
          <Field label="Description" wide><textarea rows={2} maxLength={2000} {...text("description")} /></Field></div></details>
        <Tick checked={form.visible} onChange={visible => change({ visible })} note={form.visible ? "They can order it while it's in stock." : "Only you see it."}>Show to customers</Tick>
        {item && <div className="xm-links"><button type="button" className="xm-link" onClick={onStock}>Add stock</button>{item.removed ? <Undo locationId={locationId} label="Put back" question="Put it back on the menu? It stays hidden until you show it." run={() => showExclusiveItem(locationId, item.productId, { removed: false }).then(onClose)} /> : <Undo locationId={locationId} label="Remove from the menu" question="Take it off this menu? Its bills and past sales stay, and you can put it back." run={() => showExclusiveItem(locationId, item.productId, { removed: true }).then(onClose)} />}</div>}
        {item?.elsewhere > 0 && <p className="xm-soft">Its name, brand, photo and GST are shared with {item.elsewhere} other {item.elsewhere === 1 ? "food court" : "food courts"}. Its price and stock are only for this one.</p>}
      </div>
      {save.isError && <p role="alert" className="xm-wrong xm-alert">{exclusiveError(save.error, "It wasn't saved. Try again.")}</p>}
      <footer><button type="submit" data-go disabled={save.isPending}>{save.isPending ? "Saving…" : item ? "Save changes" : price ? `Add at ${money(price)}` : "Add item"}</button></footer>
    </form>
  </Sheet>{adding && <SupplierSheet locationId={locationId} onClose={() => setAdding(false)} onSaved={id => change({ supplierId: String(id) })} />}</>;
}
ItemSheet.propTypes = { menu: PropTypes.object.isRequired, item: PropTypes.object, locationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, onClose: PropTypes.func.isRequired, onStock: PropTypes.func };
