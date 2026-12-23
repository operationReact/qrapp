import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { INDIAN_STATES, isValidGstin, withGstin } from "@/lib/invoiceCustomer";

export function Labeled({ label, className = "", children }) {
  return (
    <label className={`grid content-start gap-1 text-xs font-semibold text-[#5C554E] ${className}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Customer inputs shared by the invoice form and the saved-customer form. `onChange` receives an updater. */
export function CustomerFields({ form, onChange }) {
  const set = (key) => (event) => {
    const { value } = event.target;
    onChange((current) => ({ ...current, [key]: value }));
  };
  const gstinValid = isValidGstin(form.customerGstin);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Labeled label="Customer name"><Input maxLength={200} value={form.customerName} onChange={set("customerName")} /></Labeled>
      <Labeled label="GSTIN">
        <Input value={form.customerGstin} aria-invalid={!gstinValid} autoCapitalize="characters" autoComplete="off"
          onChange={(event) => { const { value } = event.target; onChange((current) => withGstin(current, value)); }} />
        {!gstinValid && <span className="font-normal text-rose-600">Enter a valid 15-character GSTIN.</span>}
      </Labeled>
      <Labeled label="Billing address" className="sm:col-span-2">
        <Textarea rows={3} maxLength={1000} value={form.customerAddress} onChange={set("customerAddress")} />
      </Labeled>
      <Labeled label="Place of supply"><Input maxLength={120} value={form.placeOfSupply} onChange={set("placeOfSupply")} /></Labeled>
      <Labeled label="State">
        <Select value={form.placeOfSupplyState || "none"}
          onValueChange={(value) => onChange((current) => ({ ...current, placeOfSupplyState: value === "none" ? "" : value }))}>
          <SelectTrigger className="w-full"><SelectValue>{(value) => (value === "none" ? "Select state" : value)}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Select state</SelectItem>
            {INDIAN_STATES.map(([, name]) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
      </Labeled>
      <Labeled label="Phone (optional)"><Input type="tel" maxLength={40} value={form.customerPhone} onChange={set("customerPhone")} /></Labeled>
      <Labeled label="Email (optional)"><Input type="email" maxLength={254} value={form.customerEmail} onChange={set("customerEmail")} /></Labeled>
    </div>
  );
}
