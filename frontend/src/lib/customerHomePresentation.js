// Ignore only obvious editorial placeholders, not actual customer captions.
export function meaningfulMemoryText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return /^(caption|description|client na[mn]e|event name|test|placeholder)$/i.test(text) ? "" : text;
}
