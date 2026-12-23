import { useState } from "react";
import PropTypes from "prop-types";
import { MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import { Switch } from "@/components/ui/switch";
import { customerToForm, emptyCustomer } from "@/lib/invoiceCustomer";
import { CustomerFields } from "./CustomerFields";

/**
 * Who the invoice is for. `choice` is { view, savedId, save }: "list" to pick, "card" once picked, "fields" to type;
 * the saved customer in use; and whether to keep the typed details for next time.
 */
export function InvoiceCustomerSection({ customers, isEdit, form, onFormChange, choice, onChoiceChange, tried }) {
  const [search, setSearch] = useState("");
  const pick = customer => {
    onFormChange(current => ({ ...current, ...(customer ? customerToForm(customer) : emptyCustomer()) }));
    onChoiceChange(customer ? { view: "card", savedId: customer.id, save: false } : { view: "fields", savedId: null, save: !isEdit });
  };
  const words = search.trim().toLowerCase();
  const shown = customers.filter(customer => `${customer.name} ${customer.gstin || ""}`.toLowerCase().includes(words));
  const place = [...new Set([form.placeOfSupply, form.placeOfSupplyState].filter(Boolean))].join(", ");

  if (choice.view === "card") return <div className="iv-party">
    <b>{form.customerName}</b>
    {form.customerGstin && <p>GSTIN {form.customerGstin}</p>}
    {form.customerAddress ? <p>{form.customerAddress}</p> : place && <p>{place}</p>}
    <div>
      <button type="button" onClick={() => onChoiceChange({ ...choice, view: "fields" })}>Edit details</button>
      {customers.length > 0 && <button type="button" onClick={() => onChoiceChange({ ...choice, view: "list" })}>Change customer</button>}
    </div>
  </div>;

  if (choice.view === "list") return <>
    {customers.length > 5 && <div className="kh-search iv-gap" style={{ marginTop: 0 }}><MagnifyingGlassIcon /><input type="search" aria-label="Search saved customers" placeholder="Search customers" value={search} onChange={e => setSearch(e.target.value)} /></div>}
    <ul className="iv-list">
      {shown.map(customer => <li key={customer.id}><button type="button" onClick={() => pick(customer)}>
        <span className="kh-mark" aria-hidden="true">{customer.name.charAt(0).toUpperCase()}</span>
        <span className="kh-main"><span className="kh-name">{customer.name}</span><span className="kh-sub">{customer.gstin || customer.phone || "No GSTIN"}</span></span>
      </button></li>)}
      <li><button type="button" id="iv-customer" className="iv-new" onClick={() => pick(null)}><PlusIcon weight="bold" />New customer</button></li>
    </ul>
  </>;

  return <>
    <CustomerFields form={form} onChange={onFormChange} showNameError={tried} />
    {!isEdit && <label className="pf-toggle" style={{ marginTop: 14 }}><span>{choice.savedId ? "Update the saved customer too" : "Save for next time"}<small>{choice.savedId ? "Otherwise only this invoice changes" : "Pick them from the list on your next invoice"}</small></span><Switch checked={choice.save} onCheckedChange={save => onChoiceChange({ ...choice, save })} /></label>}
    {customers.length > 0 && <button type="button" className="kh-link" onClick={() => onChoiceChange({ ...choice, view: "list" })}>Choose a saved customer</button>}
  </>;
}
InvoiceCustomerSection.propTypes = { customers: PropTypes.array.isRequired, isEdit: PropTypes.bool, form: PropTypes.object.isRequired, onFormChange: PropTypes.func.isRequired, choice: PropTypes.object.isRequired, onChoiceChange: PropTypes.func.isRequired, tried: PropTypes.bool };
