import PropTypes from "prop-types";
import { INDIAN_STATES, isValidGstin, withGstin } from "@/lib/invoiceCustomer";

/** Customer inputs shared by the invoice form and the saved-customer form. `onChange` receives an updater. */
export function CustomerFields({ form, onChange, showNameError }) {
  const field = (key, extra) => ({ value: form[key], onChange: e => { const { value } = e.target; onChange(current => ({ ...current, [key]: value })); }, ...extra });
  const badGstin = !isValidGstin(form.customerGstin), badName = showNameError && !form.customerName.trim();
  return <div className="pf-grid" style={{ marginTop: 0 }}>
    <label className="kh-field pf-full">Customer name
      <input id="iv-customer" type="text" maxLength={200} autoComplete="off" aria-invalid={badName || undefined} {...field("customerName")} />
      {badName && <span className="pf-bad">Enter the customer's name.</span>}
    </label>
    <label className="kh-field pf-full">GSTIN
      <input type="text" autoCapitalize="characters" autoComplete="off" spellCheck="false" placeholder="Leave empty if they don't have one" aria-invalid={badGstin || undefined}
        {...field("customerGstin", { onChange: e => { const { value } = e.target; onChange(current => withGstin(current, value)); } })} />
      {badGstin && <span className="pf-bad">A GSTIN has 15 characters. This one isn't complete or has a typing mistake.</span>}
    </label>
    <label className="kh-field pf-full">Billing address<textarea rows={3} maxLength={1000} {...field("customerAddress")} /></label>
    <label className="kh-field">City<input type="text" maxLength={120} {...field("placeOfSupply")} /></label>
    <label className="kh-field">State<select {...field("placeOfSupplyState")}><option value="">Select</option>{INDIAN_STATES.map(([, name]) => <option key={name}>{name}</option>)}</select></label>
    <label className="kh-field">Phone (optional)<input type="tel" maxLength={40} {...field("customerPhone")} /></label>
    <label className="kh-field">Email (optional)<input type="email" maxLength={254} {...field("customerEmail")} /></label>
  </div>;
}
CustomerFields.propTypes = { form: PropTypes.object.isRequired, onChange: PropTypes.func.isRequired, showNameError: PropTypes.bool };
