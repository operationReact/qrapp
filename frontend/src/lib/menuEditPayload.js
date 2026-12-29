import { profitToSave } from "./itemPricing.js";

// One edit contract for both JSON and multipart requests.
export function buildMenuEditPayload(form, selectedAiImage = null) {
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
    ...(typeof form.targetProfit === "string" ? { targetProfitPercent: profitToSave(form.targetProfit) } : {}),
  };
  // `asksForPrice` is only on a form whose user doesn't set prices: the numbers go to Bro & Bro when true, and stay out when false.
  if (typeof form.asksForPrice === "boolean") {
    delete payload.price;
    if (!form.asksForPrice) { delete payload.estimatedCost; delete payload.targetProfitPercent; }
  }
  if (!form.imageFile) {
    return { ...payload, imageUrl: (selectedAiImage || form.imageUrl || "").trim() };
  }
  const multipart = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value !== null && value !== undefined) multipart.append(key, String(value));
    else if (key === "estimatedCost" || key === "targetProfitPercent") multipart.append(key, "");
  }
  multipart.append("image", form.imageFile);
  return multipart;
}
