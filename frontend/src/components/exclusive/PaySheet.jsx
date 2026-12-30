import { useState } from "react";
import PropTypes from "prop-types";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { upiLink } from "@/lib/exclusiveMenu";
import { exclusiveError, paySupplier } from "@/services/exclusive-menu-service";
import { Choice, Field, Sheet, digits, money, today, useMenuChange } from "./Parts";

export const METHODS = [["UPI", "UPI"], ["BANK", "Bank"], ["CASH", "Cash"], ["CHEQUE", "Cheque"]];

/** Records money paid to a supplier: for one bill, or for the oldest ones first. It doesn't move any money. */
export default function PaySheet({ supplier, bill, locationId, onClose }) {
  const owed = bill ? Number(bill.total) - Number(bill.paid) : Number(supplier.due), [form, setForm] = useState({ amount: String(owed), method: supplier.upiId ? "UPI" : "BANK", paidOn: today(), reference: "" }), change = patch => setForm(old => ({ ...old, ...patch }));
  const amount = Number(form.amount), good = amount > 0 && amount <= owed;
  const save = useMenuChange(locationId, { mutationFn: () => paySupplier(locationId, { ...form, amount, supplierId: supplier.id, billId: bill?.id ?? null }), onSuccess: () => { toast.success(`${money(amount)} to ${supplier.name} saved`); onClose(); } });
  return <Sheet title={`Pay ${supplier.name}`} note={bill ? `Bill ${bill.billNumber}` : "Settles the oldest bills first."} onClose={onClose} busy={save.isPending}>
    <form onSubmit={event => { event.preventDefault(); if (good) save.mutate(); }}>
      <div className="xm-body">
        <p className="xm-owed"><small>You owe</small><strong>{money(owed)}</strong></p>
        <Field label="You paid" prefix="₹" inputMode="decimal" value={form.amount} onChange={event => change({ amount: digits(event.target.value) })} error={amount > owed ? `That's more than the ${money(owed)} you owe.` : undefined} />
        <div className="xm-field"><span>Paid by</span><Choice label="Paid by" value={form.method} options={METHODS} onChange={method => change({ method })} /></div>
        {form.method === "UPI" && supplier.upiId && good && <a className="xm-upi" href={upiLink(supplier, amount)}><ArrowSquareOutIcon weight="bold" aria-hidden="true" /><span><b>Open your UPI app</b><small>{supplier.upiId}, {money(amount)}. Come back and save it here.</small></span></a>}
        <div className="xm-grid"><Field label="Paid on" type="date" required max={today()} value={form.paidOn} onChange={event => change({ paidOn: event.target.value })} /><Field label="Reference" maxLength={120} placeholder="Optional" value={form.reference} onChange={event => change({ reference: event.target.value })} /></div>
        <p className="xm-soft">This only records the payment. The app doesn&apos;t send the money.</p>
      </div>
      {save.isError && <p role="alert" className="xm-wrong xm-alert">{exclusiveError(save.error, "The payment wasn't saved. Try again.")}</p>}
      <footer><button type="submit" data-go disabled={!good || save.isPending}>{save.isPending ? "Saving…" : "Save payment"}</button></footer>
    </form>
  </Sheet>;
}
PaySheet.propTypes = { supplier: PropTypes.object.isRequired, bill: PropTypes.object, locationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, onClose: PropTypes.func.isRequired };
