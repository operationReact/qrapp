import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { customerError, formToCustomer } from "@/lib/invoiceCustomer";
import { rupees } from "@/lib/expenseBills";
import { invoiceError, invoicePayload, invoiceProblem, invoiceTotals, newInvoice, SOURCE_TYPES } from "@/lib/manualInvoice";
import { createInvoiceCustomer, createManualInvoice, updateInvoiceCustomer, updateManualInvoice } from "@/services/manual-invoice-service";
import { InvoiceCustomerSection } from "./InvoiceCustomerSection";
import { InvoiceItems } from "./InvoiceItems";
import { CUSTOMERS_KEY } from "./SavedCustomersDialog";

const LAST_TAX = "manual-invoice-last-tax";
function lastTax() {
  try { return JSON.parse(localStorage.getItem(LAST_TAX)) || {}; } catch { return {}; }
}
function rememberTax({ gstRate, hsnSac }) {
  try { localStorage.setItem(LAST_TAX, JSON.stringify({ gstRate, hsnSac })); } catch { /* private browsing: choose again next time */ }
}

/** Makes a manual invoice, or edits the draft given as form values. onSaved gets the saved invoice. */
export function InvoiceForm({ initial, customers, onSaved, onClose }) {
  const queryClient = useQueryClient(), isEdit = Boolean(initial);
  const [form, setFormState] = useState(() => initial || newInvoice(lastTax()));
  const [choice, setChoice] = useState({ view: isEdit ? "card" : customers.length ? "list" : "fields", savedId: null, save: !isEdit });
  const [open, setOpen] = useState(isEdit ? -1 : 0);
  const [tried, setTried] = useState(false), [dirty, setDirty] = useState(false), [leaving, setLeaving] = useState(false);
  const [more, setMore] = useState(Boolean(initial && (initial.linked || initial.discountAmount || initial.notes)));
  const setForm = update => { setDirty(true); setFormState(update); };
  const change = patch => setForm(current => ({ ...current, ...patch }));
  const problem = invoiceProblem(form), totals = invoiceTotals(form), shown = tried ? problem : null;

  const save = useMutation({
    mutationFn: async () => {
      if (isEdit) return updateManualInvoice(initial.id, invoicePayload(form));
      const invoice = await createManualInvoice(invoicePayload(form));
      if (choice.save) {
        // The invoice exists by now, so a customer that can't be saved must not look like a failed invoice.
        try {
          await (choice.savedId ? updateInvoiceCustomer(choice.savedId, formToCustomer(form)) : createInvoiceCustomer(formToCustomer(form)));
          queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY });
        } catch (error) {
          toast.warning(customerError(error, "The invoice is saved, but the customer couldn't be added to your list."));
        }
      }
      return invoice;
    },
    onSuccess: invoice => { rememberTax(form.lineItems.at(-1)); onSaved(invoice); },
  });

  function submit(e) {
    e.preventDefault();
    setTried(true);
    if (!problem) { save.mutate(); return; }
    if (problem.item !== undefined) setOpen(problem.item);
    if (problem.field === "customer" && choice.view === "card") setChoice({ ...choice, view: "fields" });
    if (["linkedOrderId", "discountAmount"].includes(problem.field)) setMore(true);
    // Wait for a closed item or section to open before moving to the input inside it.
    setTimeout(() => {
      const input = document.getElementById(`iv-${problem.field}`);
      input?.scrollIntoView({ block: "center" });
      input?.focus({ preventScroll: true });
    });
  }
  const close = () => { if (dirty && !save.isPending) setLeaving(true); else if (!save.isPending) onClose(); };
  const note = name => shown?.field === name && <span className="pf-bad">{shown.message}</span>;

  return <Dialog open onOpenChange={o => { if (!o) close(); }}>
    <DialogContent className="kh kh-sheet pf sm:max-w-lg">
      <header className="iv-head"><DialogTitle className="kh-title">{isEdit ? "Edit draft" : "New invoice"}</DialogTitle></header>
      <form id="invoice-form" className="pf-body" noValidate onSubmit={submit}>
        <section className="pf-q"><h3>Who is it for?</h3>
          <div><InvoiceCustomerSection customers={customers} isEdit={isEdit} form={form} onFormChange={setForm} choice={choice} onChoiceChange={setChoice} tried={tried} />
            {shown?.field === "customer" && choice.view === "list" && <p className="pf-bad" style={{ margin: "8px 0 0" }}>{shown.message}</p>}</div>
        </section>
        <section className="pf-q"><h3>What are you billing?</h3>
          <div><InvoiceItems items={form.lineItems} open={open} onOpen={setOpen} onChange={lineItems => change({ lineItems })} problem={shown} /></div>
        </section>
        <section className="pf-q"><h3>Invoice details</h3>
          <div className="pf-grid" style={{ marginTop: 0 }}>
            <label className="kh-field">Date<input id="iv-invoiceDate" type="date" value={form.invoiceDate} onChange={e => change({ invoiceDate: e.target.value })} />{note("invoiceDate")}</label>
            <label className="kh-field">Type<select value={form.sourceType} onChange={e => change({ sourceType: e.target.value })}>{SOURCE_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
          <details className="kh-more" open={more} onToggle={e => setMore(e.currentTarget.open)} style={{ marginTop: 10 }}><summary>Discount, notes or linked order<CaretRightIcon weight="bold" /></summary>
            <div className="pf-grid" style={{ marginTop: 4 }}>
              <label className="kh-field pf-full">Discount<span className="pf-money pf-pre"><i>₹</i><input id="iv-discountAmount" type="number" inputMode="decimal" min="0" step="any" placeholder="None" value={form.discountAmount} onChange={e => change({ discountAmount: e.target.value })} /></span>{note("discountAmount")}
                {totals.discount > 0 && <span style={{ fontWeight: 400 }}>Comes off after GST. The PDF shows the lower total, but not the discount itself.</span>}</label>
              <label className="kh-field pf-full">Notes<textarea rows={2} maxLength={2000} placeholder="For your records. Not printed on the PDF." value={form.notes} onChange={e => change({ notes: e.target.value })} /></label>
            </div>
            <label className="pf-toggle" style={{ margin: "12px 0" }}><span>Link to an order in the app<small>Stops the same order being billed twice</small></span><Switch checked={form.linked} onCheckedChange={linked => change({ linked })} /></label>
            {form.linked && <div className="pf-grid" style={{ marginTop: 0 }}>
              <label className="kh-field">Order ID<input id="iv-linkedOrderId" type="text" inputMode="numeric" value={form.linkedOrderId} onChange={e => change({ linkedOrderId: e.target.value })} />{note("linkedOrderId")}</label>
              <label className="kh-field">Reference (optional)<input type="text" maxLength={120} value={form.linkedReference} onChange={e => change({ linkedReference: e.target.value })} /></label>
            </div>}
          </details>
        </section>
      </form>
      {save.isError && <p role="alert" className="iv-alert">{invoiceError(save.error, "The invoice wasn't saved. Check your connection and try again.")}</p>}
      {leaving
        ? <footer className="iv-foot" role="alertdialog" aria-label="Leave without saving?"><div><b>Leave without saving?</b></div><button type="button" className="kh-btn kh-danger" onClick={onClose}>Leave</button><button type="button" className="kh-btn" autoFocus onClick={() => setLeaving(false)}>Stay</button></footer>
        : <footer className="iv-foot"><div aria-live="polite"><strong>{rupees(totals.total)}</strong><span>{totals.taxable ? `${rupees(totals.taxable)} + ${rupees(totals.tax)} GST${totals.discount ? ` − ${rupees(totals.discount)}` : ""}` : "Total with GST"}</span></div>
          <button type="submit" form="invoice-form" className="kh-btn kh-go" style={{ flex: "none" }} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save draft"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
InvoiceForm.propTypes = { initial: PropTypes.object, customers: PropTypes.array.isRequired, onSaved: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
