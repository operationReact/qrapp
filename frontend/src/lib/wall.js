// Wall of Happiness and party booking: words, dates and prices.
import { meaningfulMemoryText } from "./customerHomePresentation.js";

export const PARTY_KINDS = [
  ["Birthday", "Birthday", "birthday"], ["Housewarming", "Housewarming", "feast"], ["Anniversary", "Anniversary", "birthday"], ["Corporate", "Office", "office"],
  ["Baby Shower", "Baby shower", "birthday"], ["Engagement", "Engagement", "feast"], ["Wedding", "Wedding", "feast"], ["Other", "Other", "feast"],
].map(([value, label, art]) => ({ value, label, art: `/wall/${art}.svg` }));
export const kindOf = value => PARTY_KINDS.find(kind => kind.value.toLowerCase() === String(value || "").toLowerCase()) || { value, label: value, art: "/wall/feast.svg" };

export const postTitle = post => [post.title, post.eventType && kindOf(post.eventType).label, post.caption, post.description].map(meaningfulMemoryText).find(Boolean) || "A Bro & Bro celebration";
/** The host's words, unless the title already says them. */
export const postWords = post => [post.caption, post.description].map(meaningfulMemoryText).find(text => text && text !== postTitle(post)) || "";

export function timeAgo(when, now = Date.now()) {
  const days = Math.floor((now - Date.parse(when)) / 86_400_000);
  if (!Number.isFinite(days)) return "";
  if (days < 1) return "Today";
  if (days < 2) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "Last week";
  if (days < 31) return `${Math.floor(days / 7)} weeks ago`;
  return new Date(when).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export const rupees = value => `₹${Math.round(Number(value) || 0).toLocaleString("en-IN")}`;
export const MIN_GUESTS = 10, MAX_GUESTS = 5000;
export const guestCount = text => { const n = parseInt(text, 10); return Number.isFinite(n) ? n : 0; };

/** What the server will charge for a menu and extras, or null when there is no fixed menu to price. */
export function partyTotal(menu, extras, guests) {
  if (!menu || guests < 1) return null;
  const total = Number(menu.price) * guests + extras.reduce((sum, extra) => sum + Number(extra.price), 0);
  return { total, each: total / guests };
}

const iso = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const tomorrow = (now = new Date()) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
/** The next four weekend days, leaving at least two days to cook for it. */
export function weekendDays(now = new Date()) {
  const days = [];
  for (let i = 2; days.length < 4; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    if ([0, 6].includes(day.getDay())) days.push({ value: iso(day), top: day.toLocaleDateString("en-IN", { weekday: "short" }), name: day.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) });
  }
  return days;
}

export function partyErrors(form, now = new Date()) {
  const errors = {}, guests = guestCount(form.guests);
  if (guests < MIN_GUESTS) errors.guests = `Parties start at ${MIN_GUESTS} guests.`;
  else if (guests > MAX_GUESTS) errors.guests = "For more than 5,000 guests, please call us.";
  if (!form.menuId && form.dishes.length === 0) errors.dishes = "Pick at least one dish.";
  if (!form.date || !form.time) errors.when = "Pick a day and a time.";
  else if (!(new Date(`${form.date}T${form.time}`) > now)) errors.when = "Pick a time that is still to come.";
  return errors;
}

/** What is sent. The time goes as picked, with no time zone, because the server keeps it as written. */
export function partyRequest(form, extras) {
  const chosen = extras.filter(extra => form.extras.includes(extra.id));
  return {
    eventDateTime: `${form.date}T${form.time}:00`, numberOfPeople: guestCount(form.guests), eventType: form.kind || undefined,
    // With a fixed menu the server fills in the dishes. Without one there is no price yet, so extras go in as wishes.
    menuItems: form.menuId ? ["Party menu"] : [...new Set([...form.dishes, ...chosen.map(extra => extra.name)])],
    ...(form.menuId ? { menuId: form.menuId, extraIds: chosen.map(extra => extra.id) } : {}),
    venue: form.venue.trim() || undefined, specialNotes: form.notes.trim() || undefined,
    budgetAmount: !form.menuId && Number(form.budget) > 0 ? Number(form.budget) : undefined,
    inspiredByPostId: form.from || undefined,
  };
}
