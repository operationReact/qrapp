export const INDIAN_STATES = [
  ["01", "Jammu and Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"],
  ["05", "Uttarakhand"], ["06", "Haryana"], ["07", "Delhi"], ["08", "Rajasthan"],
  ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"], ["12", "Arunachal Pradesh"],
  ["13", "Nagaland"], ["14", "Manipur"], ["15", "Mizoram"], ["16", "Tripura"],
  ["17", "Meghalaya"], ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"],
  ["21", "Odisha"], ["22", "Chhattisgarh"], ["23", "Madhya Pradesh"], ["24", "Gujarat"],
  ["25", "Daman and Diu"], ["26", "Dadra and Nagar Haveli and Daman and Diu"], ["27", "Maharashtra"],
  ["29", "Karnataka"], ["30", "Goa"], ["31", "Lakshadweep"],
  ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"], ["35", "Andaman and Nicobar Islands"],
  ["36", "Telangana"], ["37", "Andhra Pradesh"], ["38", "Ladakh"],
];
const STATE_NAME_BY_CODE = new Map(INDIAN_STATES);
STATE_NAME_BY_CODE.set("28", "Andhra Pradesh");

export const stateName = (code) => STATE_NAME_BY_CODE.get(String(code || "").padStart(2, "0")) || "";
export const stateCode = (name) => INDIAN_STATES.find(([, state]) => state === name)?.[0] || null;

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const cleanGstin = (value) => String(value || "").replace(/\s+/g, "").toUpperCase();
export const isValidGstin = (value) => !value || GSTIN.test(cleanGstin(value));

/** The customer part of the invoice form; the saved-customer form uses the same field names. */
export const emptyCustomer = () => ({
  customerName: "", customerPhone: "", customerEmail: "", customerGstin: "",
  customerAddress: "", placeOfSupply: "", placeOfSupplyState: "",
});

export const customerToForm = (customer) => ({
  customerName: customer.name || "",
  customerPhone: customer.phone || "",
  customerEmail: customer.email || "",
  customerGstin: customer.gstin || "",
  customerAddress: customer.address || "",
  placeOfSupply: customer.placeOfSupply || "",
  placeOfSupplyState: stateName(customer.placeOfSupplyStateCode),
});

export const formToCustomer = (form) => ({
  name: form.customerName.trim(),
  phone: form.customerPhone.trim() || null,
  email: form.customerEmail.trim() || null,
  gstin: cleanGstin(form.customerGstin) || null,
  address: form.customerAddress.trim() || null,
  placeOfSupply: form.placeOfSupply.trim() || null,
  placeOfSupplyStateCode: stateCode(form.placeOfSupplyState),
});

/** A GSTIN begins with its state code, so a complete one can fill an empty state. */
export function withGstin(form, value) {
  const customerGstin = cleanGstin(value);
  const state = customerGstin && isValidGstin(customerGstin) ? stateName(customerGstin.slice(0, 2)) : "";
  return { ...form, customerGstin, placeOfSupplyState: form.placeOfSupplyState || state };
}

export const isCustomerValid = (form) => Boolean(form.customerName.trim()) && isValidGstin(form.customerGstin);

export function customerError(error, fallback) {
  const code = error?.response?.data?.code || error?.response?.data?.message;
  return {
    customer_already_saved: "This customer is already in your saved list.",
    customer_gstin_invalid: "Enter a valid 15-character GSTIN.",
    customer_not_found: "This customer was removed. Close and open the list again.",
  }[code] || fallback;
}
