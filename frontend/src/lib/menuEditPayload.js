import { profitToSave } from "./itemPricing.js";

// One edit contract for both JSON and multipart requests.
/** An operator leaves out what only Bro & Bro changes: the name, the price, the cost and the profit. */
export function buildMenuEditPayload(form, selectedAiImage = null, operatorView = false) {
  const payload = {
    name: form.name.trim(),
    price: Number(form.price),
    categoryId: form.categoryId,
    description: form.description.trim(),
    available: !!form.available,
    recommended: !!form.recommended,
    tagId: form.tagId,
    ...(form.orderingAvailability ? {orderingAvailability:form.orderingAvailability} : {}),
    isVeg: !!form.isVeg,
    estimatedCost: form.estimatedCost.trim() === "" ? null : Number(form.estimatedCost),
    // Left out when it was never loaded, so that saving cannot clear it by accident.
    ...(typeof form.targetProfit === "string" ? { targetProfitPercent: profitToSave(form.targetProfit), ...(form.broShare !== undefined && { broSharePercent: form.broShare }) } : {}),
  };
  if (operatorView) for (const key of ["name", "price", "estimatedCost", "targetProfitPercent", "broSharePercent"]) delete payload[key];
  if (!form.imageFile) {
    return { ...payload, imageUrl: (selectedAiImage || form.imageUrl || "").trim() };
  }
  const multipart = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value !== null && value !== undefined) multipart.append(key, String(value));
    else if (key === "estimatedCost" || key === "targetProfitPercent" || key === "broSharePercent") multipart.append(key, "");
  }
  multipart.append("image", form.imageFile);
  return multipart;
}
