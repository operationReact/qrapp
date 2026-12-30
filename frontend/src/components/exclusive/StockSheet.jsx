import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { CameraIcon, CaretDownIcon, PlusIcon, SparkleIcon, TrashIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { shown } from "@/lib/exclusiveMenu";
import { billLines } from "@/lib/mrpGst";
import { addStockBill, exclusiveError } from "@/services/exclusive-menu-service";
import { readMrpBill } from "@/services/mrp-product-service";
import { Choice, Field, Sheet, Tick, digits, money, today, useMenuChange } from "./Parts";
import SupplierSheet from "./SupplierSheet";
import { METHODS } from "./PaySheet";

const blank = productId => ({ productId: productId ? String(productId) : "", quantity: "", amount: "", expiry: "" });
const later = (date, days) => new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10);

/** What we bought: it goes into stock at its real cost, into the expenses, and is owed to the supplier until paid. */
export default function StockSheet({ menu, locationId, productId, supplierId, onClose }) {
  const items = shown(menu), first = supplierId ?? items.find(item => item.productId === productId)?.supplierId ?? (menu.suppliers.length === 1 ? menu.suppliers[0].id : "");
  const [form, setForm] = useState({ supplierId: String(first ?? ""), billNumber: "", billDate: today(), dueDate: null, withGst: false, ourGstin: true, alreadyInStock: false, otherAmount: "", paid: "later", method: "UPI", reference: "" }), [lines, setLines] = useState([blank(productId)]), [file, setFile] = useState(null), [adding, setAdding] = useState(false);
  const change = patch => setForm(old => ({ ...old, ...patch })), edit = (index, patch) => setLines(old => old.map((line, at) => (at === index ? { ...line, ...patch } : line)));
  const supplier = menu.suppliers.find(row => String(row.id) === form.supplierId), total = lines.reduce((sum, line) => sum + Number(line.amount || 0), Number(form.otherAmount || 0)), gst = Boolean(supplier?.gstin) && form.withGst;
  const due = form.dueDate ?? (supplier?.paymentDays != null && form.billDate ? later(form.billDate, supplier.paymentDays) : "");
  const read = useMutation({ mutationFn: () => readMrpBill(locationId, file), onSuccess: bill => {
    if (!bill.bill) return;
    const { lines: found, other } = billLines(bill, items.map(item => ({ ...item, id: item.productId }))), match = menu.suppliers.find(row => (bill.gstin && row.gstin === bill.gstin) || row.name.toLowerCase() === bill.vendor?.toLowerCase());
    if (found.length) setLines(found.map(line => ({ productId: String(line.productId || ""), quantity: String(line.quantity || ""), amount: String(line.grossCost || ""), expiry: line.expiryDate || "", said: line.description })));
    change({ ...(match && { supplierId: String(match.id) }), ...(bill.billNumber && { billNumber: bill.billNumber }), ...(bill.date && { billDate: bill.date }), withGst: Boolean(bill.gstin), otherAmount: Number(other) > 0 ? String(other) : "" });
  } });
  const save = useMenuChange(locationId, {
    mutationFn: () => addStockBill(locationId, { supplierId: Number(form.supplierId), billNumber: form.billNumber, billDate: form.billDate, dueDate: due || null, withGst: gst, ourGstin: gst && form.ourGstin && Boolean(menu.companyGstin), alreadyInStock: form.alreadyInStock, otherAmount: Number(form.otherAmount || 0),
      lines: lines.map(line => ({ productId: Number(line.productId), quantity: Number(line.quantity), amount: Number(line.amount), expiry: line.expiry || null })), payment: form.paid === "now" ? { amount: Number(total.toFixed(2)), method: form.method, reference: form.reference, paidOn: null } : null }, file),
    onSuccess: () => { toast.success(form.paid === "now" ? "Stock added and paid" : `Stock added. ${money(total)} to pay ${supplier?.name}`); onClose(); },
  });
  const ready = supplier && form.billDate && lines.every(line => line.productId && Number(line.quantity) > 0 && Number(line.amount) > 0);
  if (!items.length) return <Sheet title="Add stock" onClose={onClose}><div className="xm-body"><p className="xm-soft">Add an item to the menu first. Then you can add what you bought of it.</p></div></Sheet>;
  return <><Sheet title="Add stock" note="From the supplier's bill. It's added to your expenses too." onClose={onClose} busy={save.isPending}>
    <form onSubmit={event => { event.preventDefault(); if (ready) save.mutate(); }}>
      <div className="xm-body">
        <div className="xm-bill"><label><CameraIcon weight="fill" aria-hidden="true" /><span><b>{file ? file.name : "Photo or PDF of the bill"}</b><small>{file ? "Tap to change" : "Optional. It's kept with the bill."}</small></span><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" aria-label="Bill" onChange={event => { setFile(event.target.files[0] || null); read.reset(); }} /></label>
          {file && <button type="button" disabled={read.isPending} onClick={() => read.mutate()}><SparkleIcon weight="fill" aria-hidden="true" />{read.isPending ? "Reading…" : "Fill in for me"}</button>}</div>
        {read.isSuccess && <p className="xm-soft">{read.data.bill ? "Check every line against the bill before you save." : "This doesn't look like a bill. Fill it in yourself."}</p>}{read.isError && <p role="alert" className="xm-wrong">The bill couldn&apos;t be read. Fill it in yourself.</p>}
        <div className="xm-grid">
          <Field label="Bought from" wide><span className="xm-input"><select required value={form.supplierId} onChange={event => change({ supplierId: event.target.value })}><option value="">Choose a supplier</option>{menu.suppliers.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select><button type="button" onClick={() => setAdding(true)}><PlusIcon weight="bold" />New</button></span></Field>
          <Field label="Bill number" maxLength={80} placeholder="If it has one" value={form.billNumber} onChange={event => change({ billNumber: event.target.value })} /><Field label="Bill date" type="date" required max={today()} value={form.billDate} onChange={event => change({ billDate: event.target.value })} />
        </div>
        <ol className="xm-lines">{lines.map((line, index) => { const item = items.find(row => String(row.productId) === line.productId), each = Number(line.quantity) > 0 && Number(line.amount) > 0 ? Number(line.amount) / Number(line.quantity) : null, more = each && item && Number(item.cost) > 0 ? each - Number(item.cost) : 0; return <li key={index}>
          <Field label={line.said ? `On the bill: ${line.said}` : `Item ${index + 1}`} wide><span className="xm-input"><select required value={line.productId} onChange={event => edit(index, { productId: event.target.value })}><option value="">Choose the item</option>{items.map(row => <option key={row.productId} value={row.productId}>{[row.name, row.pack].filter(Boolean).join(", ")}</option>)}</select>{lines.length > 1 && <button type="button" aria-label={`Remove item ${index + 1}`} onClick={() => setLines(old => old.filter((_, at) => at !== index))}><TrashIcon weight="bold" /></button>}</span></Field>
          <Field label="How many" inputMode="numeric" required value={line.quantity} onChange={event => edit(index, { quantity: event.target.value.replace(/\D/g, "") })} /><Field label="Paid in total" prefix="₹" inputMode="decimal" required value={line.amount} onChange={event => edit(index, { amount: digits(event.target.value) })} /><Field label="Expiry" type="date" min={today()} value={line.expiry} onChange={event => edit(index, { expiry: event.target.value })} />
          {each && <p data-up={more >= .01 || undefined}>{money(Math.round(each * 100) / 100)} each{Math.abs(more) >= .01 && `, ${money(Math.round(Math.abs(more) * 100) / 100)} ${more > 0 ? "more" : "less"} than before`}</p>}
        </li>; })}</ol>
        <button type="button" className="xm-add" onClick={() => setLines(old => [...old, blank()])}><PlusIcon weight="bold" aria-hidden="true" />Another item</button>
        {supplier?.gstin ? <Tick checked={form.withGst} onChange={withGst => change({ withGst })} note="The amounts above include it.">This bill charges GST</Tick> : supplier && <p className="xm-soft">For a bill with GST, add {supplier.name}&apos;s GST number first, in Suppliers.</p>}
        {gst && menu.companyGstin && <Tick checked={form.ourGstin} onChange={ourGstin => change({ ourGstin })} note={`${menu.companyGstin}. Then its GST can be claimed back.`}>Our GST number is on it</Tick>}
        <details className="xm-more" open={Number(form.otherAmount) > 0 || undefined}><summary>Delivery charge, or stock you already counted<CaretDownIcon weight="bold" aria-hidden="true" /></summary><div className="xm-grid"><Field label="Delivery and other charges" wide hint="Goes into expenses and what you owe. It isn't added to each item's cost." prefix="₹" inputMode="decimal" value={form.otherAmount} onChange={event => change({ otherAmount: digits(event.target.value) })} /></div><Tick checked={form.alreadyInStock} onChange={alreadyInStock => change({ alreadyInStock })} note="Saves the cost without adding the packs again.">These are already in stock</Tick></details>
        <div className="xm-field"><span>Payment</span><Choice label="Payment" value={form.paid} options={[["later", "Pay later"], ["now", "Paid now"]]} onChange={paid => change({ paid })} /></div>
        {form.paid === "now" ? <div className="xm-grid"><div className="xm-field" data-wide><span>Paid by</span><Choice label="Paid by" value={form.method} options={METHODS} onChange={method => change({ method })} /></div><Field label="Reference" wide maxLength={120} placeholder="UPI or bank reference" value={form.reference} onChange={event => change({ reference: event.target.value })} /></div>
          : <Field label="Pay by" type="date" min={form.billDate} value={due} onChange={event => change({ dueDate: event.target.value })} hint={supplier?.paymentDays != null ? `${supplier.name} gives ${supplier.paymentDays} days.` : undefined} />}
      </div>
      {save.isError && <p role="alert" className="xm-wrong xm-alert">{exclusiveError(save.error, "The bill wasn't saved. Try again.")}</p>}
      <footer><span><small>Bill total</small><b>{money(total)}</b></span><button type="submit" data-go disabled={!ready || save.isPending || read.isPending}>{save.isPending ? "Saving…" : "Add to stock"}</button></footer>
    </form>
  </Sheet>{adding && <SupplierSheet locationId={locationId} onClose={() => setAdding(false)} onSaved={id => change({ supplierId: String(id) })} />}</>;
}
StockSheet.propTypes = { menu: PropTypes.object.isRequired, locationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, productId: PropTypes.number, supplierId: PropTypes.number, onClose: PropTypes.func.isRequired };
