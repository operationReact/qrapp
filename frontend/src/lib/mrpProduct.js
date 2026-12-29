import { shareOk } from "./operatorShare.js";

/** The product's record at one location: price, stock, alert level and visibility belong to it. */
export const assignmentAt = (product, locationId) => (product?.assignments || []).find(entry => String(entry.locationId) === String(locationId));

export function stockTag(quantity, alertAt) {
  if (quantity == null) return { label: "No stock record", tone: "" };
  if (quantity <= 0) return { label: "Out of stock", tone: "as-bad" };
  if (quantity <= alertAt) return { label: "Running low", tone: "as-warn" };
  return { label: "In stock", tone: "as-good" };
}

/** A product as the screens use it, with this location's stock beside it. */
export function atLocation(product, locationId) {
  const assignment = assignmentAt(product, locationId);
  const quantity = assignment?.availableQuantity ?? product.availableQuantity ?? null;
  const alertAt = assignment?.lowStockThreshold ?? product.lowStockThreshold ?? 5;
  return { ...product, assignment, quantity, alertAt, stock: stockTag(quantity, alertAt) };
}

export const packText = product => [product.brand, product.variantIdentity !== "DEFAULT" && product.variantIdentity].filter(Boolean).join(", ");

export const productForm = product => ({
  name: product?.name || "", brand: product?.brand || "", description: product?.description || "",
  variantIdentity: product?.variantIdentity && product.variantIdentity !== "DEFAULT" ? product.variantIdentity : "",
  categoryName: product?.categoryName || "", isVeg: product?.isVeg !== false,
  mrp: product?.mrp == null ? "" : String(Number(product.mrp)),
  // The server stores an unknown cost as zero.
  costPrice: Number(product?.costPrice) > 0 ? String(Number(product.costPrice)) : "",
  initialStock: "", lowStockThreshold: "5", taxProfileId: product?.taxProfileId == null ? "" : String(product.taxProfileId), hsnSac: product?.hsnSac || "",
  operatorSharePercent: product?.operatorSharePercent == null ? "" : String(Number(product.operatorSharePercent)),
});

const details = (form, locationId) => ({
  name: form.name.trim(), brand: form.brand.trim(), description: form.description.trim(), variantIdentity: form.variantIdentity.trim(),
  categoryName: form.categoryName.trim(), isVeg: form.isVeg, mrp: Number(form.mrp), costPrice: Number(form.costPrice || 0), locationId: Number(locationId),
  taxProfileId: form.taxProfileId ? Number(form.taxProfileId) : null, hsnSac: form.hsnSac.replace(/\s/g, "") || null,
  operatorSharePercent: String(form.operatorSharePercent ?? "").trim() === "" ? null : Number(form.operatorSharePercent),
});

export const createBody = (form, locationId) => ({ ...details(form, locationId), initialStock: Number(form.initialStock || 0), lowStockThreshold: Number(form.lowStockThreshold || 0) });

/** Sends back everything the form doesn't show, and never stock: that only changes through stock movements. */
export const updateBody = (form, locationId, product, assignment) => ({
  ...details(form, locationId), active: product.active, visible: assignment.visible, available: assignment.available,
  lowStockThreshold: assignment.lowStockThreshold ?? 5,
});

/** What one sale leaves before costs: the MRP without its GST, once the product has a GST rate. */
export const priceWithoutGst = product => (product?.taxProfileId != null && Number(product.taxableAmount) > 0 ? Number(product.taxableAmount) : product?.mrp);

const whole = value => /^\d+$/.test(String(value).trim());

/** `shared` is a food court that an operator runs: there, the operator's share is decided before customers see the product. */
export function productProblem(form, isNew, shared = false) {
  if (!form.name.trim()) return { field: "name", message: "Enter the product's name." };
  if (!(Number(form.mrp) > 0)) return { field: "mrp", message: "Enter the MRP on the pack." };
  if (form.costPrice !== "" && !(Number(form.costPrice) >= 0)) return { field: "costPrice", message: "Enter what you pay for one." };
  if (form.hsnSac && !/^\d{4}(\d{2}){0,2}$/.test(form.hsnSac.replace(/\s/g, ""))) return { field: "hsnSac", message: "HSN has 4, 6 or 8 digits." };
  if (shared && !shareOk(form.operatorSharePercent)) return { field: "operatorSharePercent", message: "Enter the operator's share, from 0 to 100%." };
  if (shared && Number(form.operatorSharePercent) > 0 && !(Number(form.costPrice) > 0)) return { field: "costPrice", message: "Enter what you pay, so that the profit can be shared." };
  if (isNew && form.initialStock !== "" && !whole(form.initialStock)) return { field: "initialStock", message: "Enter a whole number." };
  if (isNew && !whole(form.lowStockThreshold)) return { field: "lowStockThreshold", message: "Enter a whole number." };
  return null;
}

/** The movement that takes stock from `current` to `counted`, or null when nothing changes. */
export function countMovement(current, counted, locationId) {
  if (!whole(counted) || current == null || Number(counted) === Number(current)) return null;
  const change = Number(counted) - Number(current);
  return { locationId, movementType: change > 0 ? "ADD_STOCK" : "REDUCE_STOCK", quantity: Math.abs(change), reason: `Stock count: counted ${Number(counted)}, was ${Number(current)}` };
}

export function mrpError(error, fallback) {
  const status = error?.response?.status;
  if (status === 400 && error.response.data?.message) return error.response.data.message;
  if (status === 401) return "Please sign in again.";
  if (status === 403) return "You can't change products at this location.";
  if (status === 409) return "Someone else changed this product. Close it and open it again.";
  if (status === 404) return "This product is no longer here. Close it and refresh.";
  return fallback;
}
