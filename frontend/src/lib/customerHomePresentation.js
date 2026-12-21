// Ignore only obvious editorial placeholders, not actual customer captions.
export function meaningfulMemoryText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return /^(caption|description|client na[mn]e|event name|test|placeholder)$/i.test(text) ? "" : text;
}

// Retail projections share the /menu response and can share category names with
// prepared food. Keep their product type, not category labels, authoritative.
export function isRegularMenuItem(item) {
  return item?.productType !== "RETAIL_PRODUCT";
}
