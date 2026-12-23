import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PlusIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { customerError, customerToForm, emptyCustomer, formToCustomer, isCustomerValid } from "@/lib/invoiceCustomer";
import { createInvoiceCustomer, removeInvoiceCustomer, updateInvoiceCustomer } from "@/services/manual-invoice-service";
import { CustomerFields } from "./CustomerFields";

export const CUSTOMERS_KEY = ["manual-invoice-customers"];

/** The saved customers: add, change or remove one. `query` is the loaded list. */
export function SavedCustomersDialog({ query, onClose }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(null); // null | { id?, form }
  const [removing, setRemoving] = useState(false), [tried, setTried] = useState(false);
  const show = next => { setEditing(next); setRemoving(false); setTried(false); save.reset(); remove.reset(); };
  const done = message => { toast.success(message); setEditing(null); setRemoving(false); queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY }); };
  const save = useMutation({
    mutationFn: ({ id, form }) => (id ? updateInvoiceCustomer(id, formToCustomer(form)) : createInvoiceCustomer(formToCustomer(form))),
    onSuccess: () => done("Customer saved"),
  });
  const remove = useMutation({ mutationFn: removeInvoiceCustomer, onSuccess: () => done("Customer removed") });
  const rows = query.data ?? [], error = save.error || remove.error;

  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet pf sm:max-w-lg">
      <header className="iv-head"><DialogTitle className="kh-title">{editing ? (editing.id ? "Edit customer" : "Add customer") : "Customers"}</DialogTitle></header>
      <div className="pf-body"><section className="pf-q">
        {editing ? <>
          <CustomerFields form={editing.form} onChange={update => setEditing(current => ({ ...current, form: update(current.form) }))} showNameError={tried} />
          {editing.id && <p className="pf-hint">Invoices you've already made keep the old details.</p>}
          {editing.id && (removing
            ? <div className="kh-actions" style={{ alignItems: "center" }}><span style={{ flex: 1 }}>Remove from your list?</span><button type="button" className="kh-btn" onClick={() => setRemoving(false)}>Keep</button><button type="button" className="kh-btn kh-danger" disabled={remove.isPending} onClick={() => remove.mutate(editing.id)}>Remove</button></div>
            : <button type="button" className="kh-link" style={{ marginTop: 8 }} onClick={() => setRemoving(true)}>Remove customer</button>)}
        </> : <>
          {query.isLoading && <p className="kh-note" role="status">Loading…</p>}
          {query.isError && <p className="kh-error" role="alert">Your customers couldn't be loaded. <button type="button" className="kh-link" onClick={() => query.refetch()}>Try again</button></p>}
          {query.isSuccess && !rows.length && <p className="kh-empty" style={{ marginTop: 0 }}><b>No customers yet</b>Add one here, then pick them on every invoice.</p>}
          {rows.length > 0 && <ul className="iv-list">{rows.map(customer => <li key={customer.id}><button type="button" onClick={() => show({ id: customer.id, form: customerToForm(customer) })}>
            <span className="kh-mark" aria-hidden="true">{customer.name.charAt(0).toUpperCase()}</span>
            <span className="kh-main"><span className="kh-name">{customer.name}</span><span className="kh-sub">{customer.gstin || customer.phone || "No GSTIN"}</span></span></button></li>)}</ul>}
        </>}
      </section></div>
      {error && editing && <p role="alert" className="iv-alert">{customerError(error, "That didn't save. Check your connection and try again.")}</p>}
      <footer className="iv-foot">{editing
        ? <><button type="button" className="kh-btn" onClick={() => show(null)}>Back</button><button type="button" className="kh-btn kh-go" style={{ flex: 1 }} disabled={save.isPending} onClick={() => { setTried(true); if (isCustomerValid(editing.form)) save.mutate(editing); }}>{save.isPending ? "Saving…" : "Save customer"}</button></>
        : <button type="button" className="kh-btn kh-go" style={{ flex: 1 }} onClick={() => show({ form: emptyCustomer() })}><PlusIcon weight="bold" />Add customer</button>}</footer>
    </DialogContent>
  </Dialog>;
}
SavedCustomersDialog.propTypes = { query: PropTypes.object.isRequired, onClose: PropTypes.func.isRequired };
