// Keeps the last menu on the phone, so the app opens with food on screen instead of an empty page.
// Saved data is always treated as old: the live menu replaces it as soon as it arrives.
const KEY = "bb-saved-menu-v1";
const MAX_AGE = 1000 * 60 * 60 * 24 * 3;
const MAX_SIZE = 1_500_000;

/** Only public menu data. Never orders, wallet or profile. */
export function isSavable(queryKey) {
  const [group, second] = queryKey;
  return group === "menu" || group === "categories"
    || (group === "locations" && second === "public" && queryKey.length === 2)
    || (group === "home-campaigns" && second === "feed")
    || (group === "combos" && second === "public");
}

const isStaffPage = () => /^\/(admin|partner|vendor|operator)/.test(globalThis.location?.pathname || "");

export function restoreSavedMenu(client, storage = globalThis.localStorage, now = Date.now()) {
  if (isStaffPage()) return;
  try {
    for (const { key, data, at } of JSON.parse(storage.getItem(KEY) || "[]")) {
      // updatedAt 1 marks it as long out of date, so opening a page always fetches the live version.
      if (isSavable(key) && now - at < MAX_AGE) client.setQueryData(key, data, { updatedAt: 1 });
    }
  } catch {
    try { storage.removeItem(KEY); } catch { /* storage unavailable */ }
  }
}

export function saveMenu(client, storage = globalThis.localStorage) {
  if (isStaffPage()) return;
  const entries = client.getQueryCache().getAll()
    .filter(({ queryKey, state }) => isSavable(queryKey) && state.status === "success" && state.dataUpdatedAt > 1)
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .slice(0, 12)
    .map(({ queryKey, state }) => ({ key: queryKey, data: state.data, at: state.dataUpdatedAt }));
  if (!entries.length) return;
  try {
    const text = JSON.stringify(entries);
    if (text.length < MAX_SIZE) storage.setItem(KEY, text);
  } catch { /* storage full or unavailable: the app still works, just without a head start */ }
}

export function keepMenuSaved(client) {
  let timer;
  client.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action?.type !== "success" || !isSavable(event.query.queryKey)) return;
    clearTimeout(timer);
    timer = setTimeout(() => saveMenu(client), 1500);
  });
}
