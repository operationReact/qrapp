import { useState } from "react";
import PropTypes from "prop-types";
import { exclusiveError, saveExclusiveSupplier } from "@/services/exclusive-menu-service";
import { Field, Sheet, digits, useMenuChange } from "./Parts";

/** Adds a supplier, or changes one. The same phone number is the same supplier at every food court. */
export default function SupplierSheet({ locationId, supplier, onClose, onSaved }) {
  const [form, setForm] = useState({ name: supplier?.name || "", phone: supplier?.phone?.replace(/^\+91/, "") || "", alternatePhone: supplier?.alternatePhone || "", address: supplier?.address || "", gstin: supplier?.gstin || "", upiId: supplier?.upiId || "", paymentDays: supplier?.paymentDays == null ? "" : String(supplier.paymentDays) });
  const set = key => event => setForm(old => ({ ...old, [key]: event.target.value }));
  const save = useMenuChange(locationId, { mutationFn: () => saveExclusiveSupplier(locationId, { ...form, id: supplier?.id ?? null, paymentDays: form.paymentDays === "" ? null : Number(form.paymentDays) }), onSuccess: saved => { onSaved?.(saved.id); onClose(); } });
  return <Sheet title={supplier ? "Edit supplier" : "New supplier"} note="Who you buy the products from. Operators don't see them." onClose={onClose} busy={save.isPending}>
    <form onSubmit={event => { event.preventDefault(); event.stopPropagation(); save.mutate(); }}>
      <div className="xm-body xm-grid">
        <Field label="Supplier's name" wide required maxLength={120} value={form.name} onChange={set("name")} />
        <Field label="Phone" required type="tel" inputMode="tel" maxLength={16} prefix="+91" value={form.phone} onChange={set("phone")} />
        <Field label="Pay within" inputMode="numeric" maxLength={3} suffix="days" placeholder="No limit" value={form.paymentDays} onChange={event => setForm(old => ({ ...old, paymentDays: digits(event.target.value) }))} />
        <Field label="UPI ID" wide hint="To open your UPI app with the amount filled in." autoCapitalize="none" placeholder="name@bank" value={form.upiId} onChange={set("upiId")} />
        <Field label="GST number" wide hint="Needed to enter bills with GST." autoCapitalize="characters" maxLength={15} value={form.gstin} onChange={event => setForm(old => ({ ...old, gstin: event.target.value.replace(/\s/g, "").toUpperCase() }))} />
        <Field label="Address" wide value={form.address} onChange={set("address")} />
        <Field label="Another phone" wide type="tel" value={form.alternatePhone} onChange={set("alternatePhone")} />
      </div>
      {save.isError && <p role="alert" className="xm-wrong xm-alert">{exclusiveError(save.error, "The supplier wasn't saved. Try again.")}</p>}
      <footer><button type="submit" data-go disabled={save.isPending || !form.name.trim() || form.phone.replace(/\D/g, "").length < 10}>{save.isPending ? "Saving…" : "Save supplier"}</button></footer>
    </form>
  </Sheet>;
}
SupplierSheet.propTypes = { locationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, supplier: PropTypes.object, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func };
