// What each kind of party looks like and which picture a dish gets. Colours are in styles/celebrations.css.
import { kindOf } from "./wall.js";

export const SCENES = ["birthday", "engagement", "wedding", "housewarming", "anniversary", "baby", "office", "other"];
const WORDS = [
  ["birthday", /birth|b'?day|turns? \d|first year/], ["baby", /baby|cradle|naming|seemantham|godh/], ["engagement", /engage|ring ceremony|roka/], ["anniversary", /anniv|jubilee/],
  ["wedding", /wedding|marriage|reception|sangeet|haldi|mehendi|shaadi/], ["housewarming", /house|gruha|griha|puja|pooja|vratam|new home/], ["office", /office|corporate|team|company|meeting|farewell|conference/],
];
/** The drawing for an event, also for names people typed themselves. */
export const sceneOf = (eventType) => { const text = String(eventType || "").toLowerCase(); return WORDS.find(([, words]) => words.test(text))?.[0] || "other"; };

/** "Corporate" is what the server keeps; people read "Office party". */
export function partyName(eventType) {
  const raw = String(eventType || "").trim().replace(/\s+event$/i, "");
  if (!raw || /^other$/i.test(raw)) return "Party";
  if (/^corporate$/i.test(raw)) return "Office party";
  return kindOf(raw).label;
}

// Only dishes the pictures really show: one biryani picture has chicken in it, the rest are vegetarian. Anything else gets a covered dish.
const MEAT = /chicken|mutton|fish|prawn|egg|keema|lamb/;
const PICTURES = [
  ["pan", /biryani|biriyani|pulao/], ["raita", /raita/], ["dosa", /dosa|idli/], ["platter", /samosa|starter|pakora|platter|snack|sandwich/],
  ["veg-burger", /burger/], ["fries", /fries/], ["juice", /juice|cooler|drink|soda|mocktail/], ["curry", /paneer|veg curry|kurma/],
];
export function pictureOf(dish) {
  const text = String(dish || "").toLowerCase();
  if (/chicken.*bir/.test(text)) return "/hero-cards/handi.webp";
  const found = MEAT.test(text) ? null : PICTURES.find(([, words]) => words.test(text));
  return found ? `/hero-cards/${found[0]}.webp` : "/party/dish.svg";
}

/** The dishes offered with a picture, and more by name. */
export const TABLE_DISHES = ["Veg Biryani", "Chicken Biryani", "Paneer Butter Masala", "Dosa and Idli", "Veg Starters", "Veg Burgers", "Raita", "Coolers"];
export const MORE_DISHES = ["Samosa", "Chicken Tikka", "Chicken Curry", "Dal Makhani", "Butter Naan", "Veg Fried Rice", "Gulab Jamun", "Salad"];

export function crowdWords(guests) {
  return guests < 10 ? "Parties start at 10 guests" : guests < 25 ? "Close family and friends" : guests < 60 ? "A full house" : guests < 120 ? "The whole block is coming" : "Now that’s a function!";
}

/** Who sits at the table: up to 13 heads, six of them in front. x is counted from the middle. */
export function seats(guests) {
  const heads = Math.max(3, Math.min(13, Math.round(guests / 6))), front = Math.min(6, heads);
  const row = (n, from) => Array.from({ length: n }, (_, i) => ({ key: `${from}-${i}`, who: (i + from) % 6, x: Math.round((i - (n - 1) / 2) * Math.min(64, 330 / n)), wait: ((i * 7 + from) % 10) / 10 }));
  return { front: row(front, 0), back: row(heads - front, 3) };
}

/** Where the dishes land on the cloth. */
export function served(dishes) {
  const list = dishes.slice(0, 8), n = list.length, w = n > 5 ? 84 : n > 3 ? 92 : 112;
  return list.map((name, i) => ({ name, src: pictureOf(name), w, h: Math.round(w * 0.82), y: n > 4 ? (i % 2 ? 8 : 46) : 26,
    x: Math.round(n > 4 ? (Math.floor(i / 2) - (Math.ceil(n / 2) - 1) / 2) * 92 + (i % 2 ? 22 : -22) : (i - (n - 1) / 2) * (w + 2)) }));
}

/** Paper bits flying up and out. */
export const confetti = (count = 46, reach = 150) => Array.from({ length: count }, (_, i) => {
  const angle = Math.PI * (0.06 + 0.88 * (i / (count - 1))), far = reach + (i * 53) % 190;
  return { key: i, colour: i % 6, tall: i % 3 > 0, x: Math.round(Math.cos(angle) * far), y: Math.round(-Math.sin(angle) * far * 1.2) };
});

const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** A month as whole weeks from Monday. Days that are gone, and today, can't be picked. */
export function monthDays(year, month, now = new Date()) {
  const first = new Date(year, month, 1), lead = (first.getDay() + 6) % 7, days = new Date(year, month + 1, 0).getDate(), today = iso(now);
  return Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => {
    const day = i - lead + 1;
    if (day < 1 || day > days) return null;
    const date = new Date(year, month, day), value = iso(date);
    return { value, day, off: value <= today, weekend: [0, 6].includes(date.getDay()), label: date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }) };
  });
}
export const skyOf = (time) => { const hour = parseInt(time, 10); return !(hour >= 0) ? "day" : hour >= 18 || hour < 5 ? "night" : hour >= 16 ? "dusk" : "day"; };
export const clock = (time) => { const [h, m] = String(time).split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
