// Words the home search bar suggests in turn. They come only from what is on
// this food court's menu right now, so every suggestion finds something.
const MAX_HINTS = 8;
const MAX_LENGTH = 26;

export function searchHints(dishes = [], categories = []) {
  const names = (list) => list.map((entry) => String(entry?.name ?? "").trim()).filter((name) => name && name.length <= MAX_LENGTH);
  const dishNames = names(dishes), categoryNames = names(categories);
  const seen = new Set(), hints = [];
  const add = (name) => {
    const key = name?.toLowerCase();
    if (!key || seen.has(key) || hints.length >= MAX_HINTS) return;
    seen.add(key);
    hints.push(name);
  };
  // Two dishes, then a category, and so on.
  for (let d = 0, c = 0; d < dishNames.length || c < categoryNames.length;) {
    add(dishNames[d++]);
    add(dishNames[d++]);
    add(categoryNames[c++]);
  }
  return hints;
}
