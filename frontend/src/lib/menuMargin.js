// Colour expresses the financial result, not whether it meets a target margin.
export function getMarginTone(pct) {
  if (pct == null || !Number.isFinite(pct)) return "unknown";
  return pct > 0 ? "profit" : pct < 0 ? "loss" : "even";
}

export function getMarginClass(pct) {
  switch (getMarginTone(pct)) {
    case "profit": return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "loss": return "bg-red-50 text-red-600 border-red-200";
    default: return "bg-zinc-100 text-zinc-600 border-zinc-200";
  }
}
