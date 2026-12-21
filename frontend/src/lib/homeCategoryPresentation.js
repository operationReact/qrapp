import { normalizeCategoryName, resolveCategoryIconKey } from "./categoryIconResolver.js";

// Storefront-only editorial labels. Never use these as category IDs, filters or URLs.
const editorial = {
  "breakfast specials": { title: "Breakfast Favourites", subtitle: "A delicious start to your day", icon: "breakfast", tone: "gold" },
  "lunch meals": { title: "The Lunch Table", subtitle: "Hearty meals for your lunch break", icon: "lunch", tone: "rose" },
  "sandwiches": { title: "The Sandwich Bar", subtitle: "Toasted bites and tasty fillings", icon: "sandwich", tone: "sage" },
  "maggi corner": { title: "Maggi Corner", subtitle: "Noodle favourites", icon: "noodles", tone: "gold" },
  "dosa corner": { title: "The Dosa Kitchen", subtitle: "Crisp South Indian classics", icon: "south-indian", tone: "gold" },
  "evening snacks": { title: "Evening Bites", subtitle: "Something for your evening break", icon: "snacks", tone: "gold" },
  "evening quick snack bites": { title: "Quick Evening Bites", subtitle: "Light bites to enjoy on the go", icon: "snacks", tone: "sage" },
  "beverages": { title: "Refreshments", subtitle: "A refreshing sip for any time", icon: "beverage", tone: "sage" },
  "drinks": { title: "Drinks", subtitle: "Cool sips and favourites", icon: "beverage", tone: "sage" },
  "packaged drinks": { title: "Packaged Drinks", subtitle: "Grab a refreshing drink", icon: "beverage", tone: "sage" },
  "desserts": { title: "Sweet Treats", subtitle: "A little something sweet", icon: "dessert", tone: "rose" },
  "combos": { title: "Signature Combos", subtitle: "Your favourites, paired together", icon: "meal", tone: "rose" },
  "biscuits": { title: "Biscuits", subtitle: "A little crunch with your break", icon: "bakery", tone: "gold" },
  "snacks": { title: "Snacks", subtitle: "Small bites for any time", icon: "snacks", tone: "gold" },
};

const tones = { breakfast:"gold", lunch:"rose", dinner:"rose", biryani:"gold", sandwich:"sage", wraps:"sage", healthy:"sage", salad:"sage", beverage:"sage", juice:"sage", tea:"gold", coffee:"gold", dessert:"rose", icecream:"rose", bakery:"gold", snacks:"gold" };

export function homeCategoryPresentation(name) {
  const original = String(name || "Specials").trim() || "Specials";
  const known = editorial[normalizeCategoryName(original)];
  if (known && Object.hasOwn(editorial, normalizeCategoryName(original))) return known;
  const icon = resolveCategoryIconKey(original);
  // Custom categories retain their actual names, without invented descriptions.
  return { title: original, subtitle: "", icon, tone: tones[icon] || "neutral" };
}
