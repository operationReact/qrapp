import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { customerToForm, emptyCustomer } from "@/lib/invoiceCustomer";
import { CustomerFields } from "./CustomerFields";

/**
 * Picks a saved customer or takes new details. `choice` is { picked, open, save }: the saved id or "new",
 * whether the inputs are showing, and whether to keep the details for next time.
 */
export function InvoiceCustomerSection({ customers, isEdit, form, onFormChange, choice, onChoiceChange }) {
  const pick = (value) => {
    const customer = customers.find((entry) => String(entry.id) === value);
    onFormChange((current) => ({ ...current, ...(customer ? customerToForm(customer) : emptyCustomer()) }));
    onChoiceChange(customer
      ? { picked: value, open: false, save: false }
      : { picked: "new", open: true, save: true });
  };
  const hasCustomers = customers.length > 0;
  const showFields = choice.open || (!hasCustomers && !isEdit);
  const label = (value) => customers.find((entry) => String(entry.id) === value)?.name
    || (value === "new" ? "New customer" : "Choose a customer");

  return (
    <section className="grid gap-3 rounded-xl border border-[#E7E0D8] p-3" aria-label="Customer">
      <p className="text-sm font-semibold">Customer</p>
      {hasCustomers && (
        <Select value={choice.picked} onValueChange={pick}>
          <SelectTrigger className="h-11 w-full bg-white" aria-label="Saved customer"><SelectValue>{label}</SelectValue></SelectTrigger>
          <SelectContent>
            {customers.map((entry) => <SelectItem key={entry.id} value={String(entry.id)}>{entry.name}</SelectItem>)}
            <SelectItem value="new">New customer</SelectItem>
          </SelectContent>
        </Select>
      )}
      {!showFields && form.customerName && (
        <div className="flex items-start justify-between gap-3 rounded-lg bg-[#F5F1EB] p-3 text-xs leading-5 text-[#5C554E]">
          <div className="min-w-0 break-words">
            <p className="text-sm font-semibold text-[#24211F]">{form.customerName}</p>
            {form.customerGstin && <p>GSTIN {form.customerGstin}</p>}
            {form.customerAddress && <p>{form.customerAddress}</p>}
            {(form.placeOfSupply || form.placeOfSupplyState) && (
              <p>Place of supply: {[...new Set([form.placeOfSupply, form.placeOfSupplyState].filter(Boolean))].join(", ")}</p>
            )}
          </div>
          <Button variant="outline" className="h-9 shrink-0 bg-white" onClick={() => onChoiceChange({ ...choice, open: true })}>Change</Button>
        </div>
      )}
      {showFields && (
        <>
          <CustomerFields form={form} onChange={onFormChange} />
          {!isEdit && (
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <Checkbox checked={choice.save} onCheckedChange={(checked) => onChoiceChange({ ...choice, save: Boolean(checked) })} />
              {choice.picked && choice.picked !== "new" ? "Update the saved customer too" : "Save this customer for next time"}
            </label>
          )}
        </>
      )}
    </section>
  );
}
