import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, PlusIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { rupees } from "@/lib/expenseBills";
import { profitOn } from "@/lib/itemCosts";
import { createBody, mrpError, packText, productForm, productProblem, updateBody } from "@/lib/mrpProduct";
import { exact, withoutGst } from "@/lib/mrpGst";
import { shareSplit } from "@/lib/operatorShare";
import { assignCatalogProduct, createCatalogProduct, getMrpSetup, getSimilarCatalogProducts, reuseCatalogProductImage, updateCatalogProduct, uploadCatalogImage } from "@/services/mrp-product-service";
import { productImage, ProductPhoto, ProductThumb } from "./ProductPhoto";

/** Adds a product to one location, or edits the one given. */
export function ProductForm({ product, locationId, categories, onSaved, onClose }) {
  const queryClient = useQueryClient(), isNew = !product;
  const [form, setForm] = useState(() => productForm(product));
  const [file, setFile] = useState(null), [importing, setImporting] = useState(false);
  const [tried, setTried] = useState(false), [dirty, setDirty] = useState(false), [leaving, setLeaving] = useState(false);
  // A category that isn't offered as a button is typed instead.
  const [naming, setNaming] = useState(() => Boolean(product?.categoryName) && !categories.includes(product.categoryName));
  const change = patch => { setDirty(true); setForm(current => ({ ...current, ...patch })); };
  const gstRates = useQuery({ queryKey: ["mrp-setup", locationId], queryFn: () => getMrpSetup(locationId), select: setup => setup.rates }), model = useQuery({ queryKey: ["mrp-setup", locationId], queryFn: () => getMrpSetup(locationId), select: setup => setup.operatingModel }), shared = model.data === "OPERATOR_MANAGED";
  const gst = gstRates.data?.find(rate => String(rate.id) === form.taxProfileId), price = gst && Number(form.mrp) > 0 ? withoutGst(form.mrp, gst.rate) : null;
  const problem = productProblem(form, isNew, shared), split = shared ? shareSplit(form.mrp, form.costPrice, form.operatorSharePercent, gst?.rate) : null, profit = profitOn(price?.sales ?? form.mrp, form.costPrice);

  const [similarName, setSimilarName] = useState("");
  useEffect(() => { const timer = setTimeout(() => setSimilarName(form.name.trim()), 350); return () => clearTimeout(timer); }, [form.name]);
  const similarQuery = useQuery({ queryKey: ["mrp-similar", locationId, similarName], queryFn: () => getSimilarCatalogProducts(locationId, similarName), enabled: similarName.length >= 2 });
  // A new product may already exist elsewhere; an existing one without a photo may borrow one.
  const similar = (similarQuery.data || []).filter(entry => String(entry.productId) !== String(product?.id)).filter(entry => isNew || (!product.imageUrl && !file && entry.shareableImage));

  const done = message => { toast.success(message); queryClient.invalidateQueries({ queryKey: ["mrp-similar"] }); onSaved(); };
  const save = useMutation({
    mutationFn: async () => {
      const saved = isNew ? await createCatalogProduct(createBody(form, locationId)) : await updateCatalogProduct(product.id, updateBody(form, locationId, product, product.assignment));
      if (file) {
        // The product is saved by now, so a photo that fails must not look like a failed product.
        try { await uploadCatalogImage(product?.id ?? saved.id, locationId, file); } catch { toast.warning("The product is saved, but its photo didn't upload. Open it and add the photo again."); }
      }
    },
    onSuccess: () => done(isNew ? "Product added" : "Product saved"),
  });
  const addExisting = useMutation({
    mutationFn: id => assignCatalogProduct(id, { locationId: Number(locationId), mrp: Number(form.mrp), costPrice: Number(form.costPrice || 0), categoryName: form.categoryName.trim() || null, visible: true, available: true, lowStockThreshold: Number(form.lowStockThreshold || 5), initialStock: Number(form.initialStock || 0), operatorSharePercent: form.operatorSharePercent.trim() === "" ? null : Number(form.operatorSharePercent) }),
    onSuccess: saved => done(saved?.visible === false ? "Added, but hidden until you set the operator's share" : "Product added to this location"),
  });
  const borrow = useMutation({ mutationFn: id => reuseCatalogProductImage(product.id, locationId, id), onSuccess: () => done("Photo added") });
  const error = save.error || addExisting.error || borrow.error, busy = save.isPending || addExisting.isPending || borrow.isPending;

  function submit(e) {
    e.preventDefault();
    setTried(true);
    if (problem) {
      const input = document.getElementById(`mrp-${problem.field}`);
      input?.scrollIntoView({ block: "center" });
      input?.focus({ preventScroll: true });
    } else if (!importing) save.mutate();
  }
  const bad = name => tried && problem?.field === name;
  const field = (name, extra) => ({ id: `mrp-${name}`, value: form[name], "aria-invalid": bad(name) || undefined, onChange: e => change({ [name]: e.target.value }), ...extra });
  const note = name => bad(name) && <span className="pf-bad">{problem.message}</span>;
  const close = () => { if (busy) return; if (dirty || file) setLeaving(true); else onClose(); };

  return <Dialog open onOpenChange={o => { if (!o) close(); }}>
    <DialogContent className="kh kh-sheet pf mx mx-form sm:max-w-lg">
      <header className="iv-head"><DialogTitle className="kh-title">{isNew ? "Add product" : "Edit product"}</DialogTitle></header>
      <form id="mrp-form" className="pf-body" noValidate onSubmit={submit}>
        <label className="kh-field mx-full">Name<input type="text" maxLength={200} autoComplete="off" placeholder="Dark Fantasy" {...field("name")} />{note("name")}</label>
        {isNew && similar.length > 0 && <div className="as-fill mx-full"><p><b>Is it one of these?</b> Enter the MRP below, then add it here instead of making a second one.</p>
          {similar.map(entry => <div key={entry.productId} className="as-same"><ProductThumb product={entry} /><span className="kh-main as-wrap"><span className="kh-name">{entry.name}</span><span className="kh-sub">{packText(entry) || entry.categoryName}</span></span>{entry.assignedToLocation ? <span className="as-tag as-good">Already here</span> : <button type="button" className="kh-btn" disabled={busy || !(Number(form.mrp) > 0)} onClick={() => addExisting.mutate(entry.productId)}>Add this</button>}</div>)}</div>}
        <label className="kh-field">Brand<input type="text" maxLength={120} autoComplete="off" placeholder="Sunfeast" {...field("brand")} /></label>
        <label className="kh-field">Pack size<input type="text" maxLength={120} autoComplete="off" placeholder="300 ml" {...field("variantIdentity")} /></label>
        <label className="kh-field">MRP<span className="pf-money pf-pre"><i>₹</i><input type="number" inputMode="decimal" min="0" step="any" placeholder="0" {...field("mrp")} /></span>{note("mrp")}</label>
        <label className="kh-field">You pay<span className="pf-money pf-pre"><i>₹</i><input type="number" inputMode="decimal" min="0" step="any" placeholder="Not set" {...field("costPrice")} /></span>{note("costPrice")}</label>
        <div className="mx-full mx-gst"><span className="mx-label">GST and HSN on the supplier’s bill</span>
          <div className="mx-gstrow"><div className="pf-seg" role="group" aria-label="GST rate">{(gstRates.data || []).map(rate => <button key={rate.id} type="button" aria-pressed={form.taxProfileId === String(rate.id)} onClick={() => change({ taxProfileId: String(rate.id) })}>{Number(rate.rate)}%</button>)}</div>
            <label className="kh-field"><span className="kh-sr">HSN code</span><input type="text" inputMode="numeric" maxLength={11} autoComplete="off" placeholder="HSN" {...field("hsnSac")} /></label></div>{note("hsnSac")}
          {!gst && gstRates.isSuccess && <span className="kh-sub">Not chosen yet, so it’s billed at 5%.</span>}</div>
        {profit && <p className={`mx-profit mx-full ${profit.amount < 0 ? "as-lossy" : ""}`}>{price?.gst > 0 && `${rupees(price.gst)} of the MRP is GST. `}{profit.amount < 0 ? `You'd lose ${rupees(-profit.amount)} on each one.` : <>You keep <b>{rupees(profit.amount)}</b> on each one ({profit.percent}%).</>}{price?.gst > 0 && " Enter what you pay without GST if your GST number is on the bill."}</p>}
        {shared && <div className="mx-full mx-share"><label className="kh-field">Operator&apos;s share of the profit (%)<input type="text" inputMode="decimal" maxLength={6} autoComplete="off" placeholder="0 to 100" {...field("operatorSharePercent")} />{note("operatorSharePercent")}</label>
          <p aria-live="polite">{split?.operator != null && split.profit > 0 ? <>The operator gets <b>{exact(split.operator)}</b> and you keep <b>{exact(split.ours)}</b> of the {exact(split.profit)} profit on each one.</> : "The operator sees this before customers can buy the product. You can change it at any time."}</p></div>}
        {isNew && <><label className="kh-field">Stock now<input type="number" inputMode="numeric" min="0" step="1" placeholder="0" {...field("initialStock")} />{note("initialStock")}</label>
          <label className="kh-field">Warn me at<input type="number" inputMode="numeric" min="0" step="1" {...field("lowStockThreshold")} />{note("lowStockThreshold")}</label></>}

        <div className="mx-full"><span className="mx-label">Category</span>
          <div className="pf-chips" role="group" aria-label="Category">{categories.map(name => <button key={name} type="button" className="pf-chip" aria-pressed={!naming && form.categoryName === name} onClick={() => { setNaming(false); change({ categoryName: name }); }}>{name}</button>)}
            <button type="button" className="pf-chip" aria-pressed={naming} onClick={() => { if (!naming) { setNaming(true); change({ categoryName: "" }); } }}><PlusIcon weight="bold" />New</button></div>
          {naming && <input type="text" className="mx-new" aria-label="New category name" maxLength={100} autoComplete="off" placeholder="New category name" {...field("categoryName")} />}</div>
        <div className="mx-full mx-line"><span className="mx-label">Food type</span>
          <div className="pf-seg" role="group" aria-label="Food type">{[[true, "Veg"], [false, "Non-veg"]].map(([value, label]) => <button key={label} type="button" aria-pressed={form.isVeg === value} onClick={() => change({ isVeg: value })}>{label}</button>)}</div></div>

        <div className="mx-full mx-pack"><ProductPhoto current={productImage(product)} file={file} onChange={setFile} onBusy={setImporting} />
          {!isNew && similar.length > 0 && <div className="as-fill"><p><b>Same pack elsewhere?</b> You can use its photo.</p>{similar.map(entry => <div key={entry.productId} className="as-same"><ProductThumb product={entry} /><span className="kh-main as-wrap"><span className="kh-name">{entry.name}</span><span className="kh-sub">{packText(entry)}</span></span><button type="button" className="kh-btn" disabled={busy} onClick={() => borrow.mutate(entry.productId)}>Use photo</button></div>)}</div>}</div>
        <details className="kh-more mx-full" open={Boolean(product?.description) || undefined}><summary>Description<CaretRightIcon weight="bold" /></summary><label className="kh-field"><span className="kh-sr">Shown on the product page</span><textarea rows={2} {...field("description")} /></label></details>
      </form>
      {error && <p role="alert" className="iv-alert">{mrpError(error, "That didn't save. Check your connection and try again.")}</p>}
      {leaving
        ? <footer className="iv-foot" role="alertdialog" aria-label="Leave without saving?"><div><b>Leave without saving?</b></div><button type="button" className="kh-btn kh-danger" onClick={onClose}>Leave</button><button type="button" className="kh-btn" autoFocus onClick={() => setLeaving(false)}>Stay</button></footer>
        : <footer className="iv-foot"><button type="submit" form="mrp-form" className="kh-btn kh-go" style={{ flex: 1 }} disabled={busy || importing}>{busy ? "Saving…" : isNew ? "Add product" : "Save changes"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
ProductForm.propTypes = { product: PropTypes.object, locationId: PropTypes.string.isRequired, categories: PropTypes.array.isRequired, onSaved: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
