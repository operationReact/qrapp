import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { customerError, customerToForm, emptyCustomer, formToCustomer, isCustomerValid } from "@/lib/invoiceCustomer";
import {
  createInvoiceCustomer, listInvoiceCustomers, removeInvoiceCustomer, updateInvoiceCustomer,
} from "@/services/manual-invoice-service";
import { CustomerFields } from "./CustomerFields";

export const CUSTOMERS_KEY = ["manual-invoice-customers"];

export function SavedCustomersDialog({ onClose }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(null); // null | { id?, form }
  const [removing, setRemoving] = useState(null);
  const customers = useQuery({ queryKey: CUSTOMERS_KEY, queryFn: listInvoiceCustomers });
  const refresh = () => queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY });

  const save = useMutation({
    mutationFn: ({ id, form }) => (id
      ? updateInvoiceCustomer(id, formToCustomer(form))
      : createInvoiceCustomer(formToCustomer(form))),
    onSuccess: () => { toast.success("Customer saved"); setEditing(null); refresh(); },
    onError: (error) => toast.error(customerError(error, "Could not save the customer. Try again.")),
  });
  const remove = useMutation({
    mutationFn: removeInvoiceCustomer,
    onSuccess: () => { toast.success("Customer removed"); setRemoving(null); refresh(); },
    onError: (error) => toast.error(customerError(error, "Could not remove the customer. Try again.")),
  });
  const rows = customers.data ?? [];

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl p-4 sm:max-w-xl sm:p-6">
        <DialogHeader><DialogTitle>{editing ? (editing.id ? "Edit customer" : "Add customer") : "Saved customers"}</DialogTitle></DialogHeader>
        {editing ? (
          <>
            <CustomerFields form={editing.form}
              onChange={(update) => setEditing((current) => ({ ...current, form: update(current.form) }))} />
            {editing.id && <p className="text-xs text-[#756D64]">Invoices you already made keep the old details.</p>}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)}>Back</Button>
              <Button className="bg-[#24211F] hover:bg-[#3A3530]" disabled={!isCustomerValid(editing.form) || save.isPending}
                onClick={() => save.mutate(editing)}>{save.isPending ? "Saving…" : "Save customer"}</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            {customers.isLoading && <p className="py-6 text-center text-sm text-[#756D64]">Loading…</p>}
            {customers.isError && (
              <div className="py-6 text-center text-sm text-[#756D64]">
                <p>Could not load your customers.</p>
                <Button variant="outline" className="mt-3" onClick={() => customers.refetch()}>Try again</Button>
              </div>
            )}
            {customers.isSuccess && rows.length === 0 && (
              <p className="py-6 text-center text-sm text-[#756D64]">Add a customer once, then pick them on every invoice.</p>
            )}
            {rows.length > 0 && (
              <ul className="divide-y divide-[#E7E0D8] border-y border-[#E7E0D8]">
                {rows.map((customer) => (
                  <li key={customer.id} className="py-3">
                    <p className="font-semibold text-[#24211F]">{customer.name}</p>
                    {customer.gstin && <p className="mt-0.5 text-xs text-[#5C554E]">GSTIN {customer.gstin}</p>}
                    {customer.address && <p className="mt-0.5 text-xs leading-5 text-[#756D64]">{customer.address}</p>}
                    {removing === customer.id ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className="mr-auto">Remove this customer? Existing invoices stay.</span>
                        <Button variant="outline" className="h-9" onClick={() => setRemoving(null)}>Keep</Button>
                        <Button className="h-9 bg-rose-700 hover:bg-rose-800" disabled={remove.isPending} onClick={() => remove.mutate(customer.id)}>Remove</Button>
                      </div>
                    ) : (
                      <div className="mt-2 flex gap-2">
                        <Button variant="outline" className="h-9" aria-label={`Edit ${customer.name}`}
                          onClick={() => setEditing({ id: customer.id, form: customerToForm(customer) })}>Edit</Button>
                        <Button variant="ghost" className="h-9 text-rose-700" aria-label={`Remove ${customer.name}`}
                          onClick={() => setRemoving(customer.id)}>Remove</Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Button className="h-11 rounded-xl bg-[#24211F] hover:bg-[#3A3530]" onClick={() => setEditing({ form: emptyCustomer() })}>
              <Plus className="size-4" /> Add customer
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
