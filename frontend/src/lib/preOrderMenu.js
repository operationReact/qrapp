// Groups pre-order dishes the same way as the home menu: by the dish's own
// menu category, in the category's display order. Nothing is hard-coded here;
// categories come from the menu API.

/** True when the dish is served in the meal period (no periods set = every period). */
export function servedInPeriod(item, periodId) {
  const ids = Array.isArray(item?.preorderMealPeriods) ? item.preorderMealPeriods : [];
  return !periodId || ids.length === 0 || ids.includes(periodId);
}

function categoryOf(item) {
  const c = item?.category;
  const name = (c?.name || "").trim() || "Other";
  return { key: c?.id != null ? "id:" + c.id : "name:" + name.toLowerCase(), name, order: Number.isFinite(Number(c?.displayOrder)) ? Number(c.displayOrder) : Number.MAX_SAFE_INTEGER };
}

/**
 * @returns {{key:string,name:string,items:object[]}[]} sections in menu order
 */
export function groupPreOrderMenu(items, { periodId = "", diet = "ALL", search = "" } = {}) {
  const q = search.trim().toLowerCase();
  const sections = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    if (!servedInPeriod(item, periodId)) continue;
    if (diet === "VEG" && item.isVeg !== true) continue;
    if (diet === "NONVEG" && item.isVeg !== false) continue;
    const cat = categoryOf(item);
    if (q && !`${item.name || ""} ${cat.name}`.toLowerCase().includes(q)) continue;
    if (!sections.has(cat.key)) sections.set(cat.key, { ...cat, items: [] });
    sections.get(cat.key).items.push(item);
  }
  return [...sections.values()]
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map(({ key, name, items }) => ({ key, name, items }));
}

/** Splits a cart into what can stay at the new pickup period and the names that cannot. */
export function pruneCartForPeriod(quantities, items, periodId) {
  const kept = {}, removed = [];
  for (const [id, qty] of Object.entries(quantities || {})) {
    const item = (items || []).find(i => String(i.id) === String(id));
    if (item && !servedInPeriod(item, periodId)) removed.push(item.name);
    else kept[id] = qty;
  }
  return { kept, removed };
}
