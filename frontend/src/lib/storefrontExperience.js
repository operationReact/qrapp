import { resolveCategoryIconKey } from "./categoryIconResolver.js";

// Time is local to the food court, not the device's current timezone.
export function mealPeriod(date = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",hourCycle:"h23"}).format(date));
  if(hour>=7 && hour<11) return {key:"breakfast",title:"A delicious start",subtitle:"Discover breakfast favourites",pattern:/breakfast|idli|dosa|oat|toast|poha|upma/i};
  if(hour>=11 && hour<15) return {key:"lunch",title:"Make your lunch break count",subtitle:"Discover meals and combos",pattern:/lunch|meal|thali|rice|biryani|combo/i};
  if(hour>=15 && hour<19) return {key:"snacks",title:"A little break, a lot of flavour",subtitle:"Discover snacks and refreshments",pattern:/snack|tea|chai|coffee|sandwich|shake|beverage|drink|maggi|noodle/i};
  return {key:"evening",title:"Something delicious for your day",subtitle:"Explore your food court menu",pattern:/dinner|meal|snack|combo/i};
}
export function prioritizeForPeriod(items,period) {
  const matches = item => period.pattern.test(item.category?.name || "") || period.pattern.test(item.name || "");
  return [...items.filter(matches),...items.filter(item=>!matches(item))];
}
export function foodIllustration(item) {
  const name=String(item?.name||"").toLowerCase();
  const category=item?.category?.name || "";
  if(/\b(oreo|biscuit|cookie|cracker)/.test(name+" "+category.toLowerCase())) return "bakery";
  if(/milk\s?shake|smoothie/.test(name))return "milkshake";
  if(/maggi|noodles|ramen/.test(name+" "+category.toLowerCase()))return "noodles";
  if(/cola|soda|soft drink/.test(name))return "beverage";
  if(/pakoda|pakora|bajji|kebab|onion rings|paanipuri|veggie fingers/.test(name))return "snacks";
  const fromName=resolveCategoryIconKey(name);
  return fromName==="generic-food"?resolveCategoryIconKey(category):fromName;
}

/** Artwork is representative, never a claim about exact ingredients or serving size. */
export function productArtwork(item) {
  const n=String(item?.name||"").toLowerCase();
  const rules=[
    [/cream\s*bun/,"cream-bun"],[/dil\s*(kish|khush|kush)/,"dil-kish"],[/dil\s*pasand/,"dil-pasand"],
    [/kebab|kabab/,"kebab"],[/chapati|chapathi|roti combo/,"chapathi"],[/\bthali\b/,"thali"],
    [/maggi|noodle|ramen/,"noodles"],[/\bpasta\b/,"pasta"],[/palak.*pak|pakoda|pakora/,"pakoda"],
    [/mirchi.*baj|chilli.*baj/,"bajji"],[/paani\s*puri|pani\s*puri|golgappa/,"pani-puri"],
    [/onion ring/,"onion-rings"],[/veggie finger/,"veggie-fingers"],
    [/milk\s*shake|smoothie/,"milkshake"],[/sandwich|toast/,"sandwich"],[/oreo|biscuit|cookie/,"cookies"],
    [/cola|soda/,"beverage"],[/biryani|rice/,"rice"],[/dosa/,"dosa"],[/idli/,"idli"],[/oat/,"oats"]
  ];
  return rules.find(([p])=>p.test(n))?.[1]||null;
}
export function categoryShortLabel(name) {
  return /evening quick snack bites/i.test(name)?"Quick bites":name;
}
