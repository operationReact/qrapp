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
  };
  if (!form.imageFile) {
    return { ...payload, imageUrl: (selectedAiImage || form.imageUrl || "").trim() };
  }
  const multipart = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value !== null && value !== undefined) multipart.append(key, String(value));
    else if (key === "estimatedCost") multipart.append(key, "");
  }
  multipart.append("image", form.imageFile);
  return multipart;
}
