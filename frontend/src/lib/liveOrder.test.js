import test from "node:test";
import assert from "node:assert/strict";
import { burned, hasShown, inOrderOfInterest, kindOf, markShown, orderCall, scenesOf, slidesOf, wordsFor } from "./liveOrder.js";

const order = (status, names = ["Mini Meals"], extra = {}) => ({
  id: 7, orderNumber: "MEENAKSHI_TOWERS-20261225-0042", status, locationName: "Meenakshi Towers", createdAt: "2026-12-25T13:00:00",
  items: names.map((item) => (typeof item === "string" ? { name: item, quantity: 1, imageUrl: "/x.webp" } : { quantity: 1, imageUrl: "/x.webp", ...item })), ...extra,
});
const bars = (o) => scenesOf(o).map((scene) => `${wordsFor(o, scene).bar}: ${scene.name}`);

test("every dish on the real menu is described the way it is made", () => {
  const menu = {
    tawa: ["Plain Dosa", "Upma Dosa", "Paneer Dosa", "Uthappam", "Chapathi Combo", "Single Chapathi", "Aloo Methi Paratha"],
    grill: ["Veg Cheese Sandwich", "Paneer Cheese Sandwich", "Corn Sandwich"],
    fry: ["Mysore Bajji", "Puri"],
    steam: ["Idly", "Ghee Karam Idly"],
    pan: ["Veg Biryani", "Paneer Biryani", "Mini Meals", "Full Meals"],
    hob: ["Jeera Rice", "Pulihora", "Upma", "Uggani", "uggani", "White Sauce Pasta"],
    cold: ["Muskmelon Milk Shake", "Butter Milk", "Lemon Soda", "Watermelon Juice", "Pineapple Juice"],
    cup: ["Masala Chai", "Filter Coffee", "Badam Milk"],
  };
  for (const [kind, names] of Object.entries(menu)) for (const name of names) assert.equal(kindOf({ name }), kind, name);
  assert.equal(kindOf({ name: "Cold Coffee" }), "cold");
  assert.equal(kindOf({ name: "Masala Chai", category: "Cold Drinks" }), "cup", "the name decides before the category");
  assert.equal(kindOf({ name: "Sweet Lime", category: "Juice" }), "cold");
  assert.equal(kindOf({ name: "Dairy Milk 112g", packed: true }), "pack");
  assert.equal(kindOf({ name: "Chef's Surprise", category: "Specials" }), "fresh", "no guess when nothing tells");
});

test("a chapathi and a soda in one order each get their own words", () => {
  assert.deepEqual(bars(order("PREPARING", ["Lemon Soda", { name: "Chapathi Combo", quantity: 2 }, { name: "Bingo", packed: true, imageUrl: null }, { name: "Maaza", packed: true, imageUrl: null }])),
    ["On the tawa now: Chapathi Combo × 2", "Mixing now: Lemon Soda", "Packing now: Bingo, Maaza"]);
});

test("an item the kitchen ticked is ready while the rest is still being made", () => {
  const mixed = order("PREPARING", ["Chapathi Combo", { name: "Lemon Soda", ready: true }]);
  assert.deepEqual(bars(mixed), ["On the tawa now: Chapathi Combo", "This one’s ready: Lemon Soda"]);
  assert.equal(wordsFor(mixed, scenesOf(mixed)[1]).stage, "Lemon Soda is ready");
  const packets = order("PREPARING", [{ name: "Bingo", packed: true, imageUrl: null, ready: true }, { name: "Maaza", packed: true, imageUrl: null }]);
  assert.deepEqual(bars(packets), ["This one’s ready: Bingo", "Packing now: Maaza"], "a ticked packet does not share a scene with an open one");
  assert.equal(bars(order("ORDER_PLACED", [{ name: "Lemon Soda", ready: true }]))[0], "Order placed: Lemon Soda");
});

test("a big order shares scenes instead of taking a minute", () => {
  const big = order("PREPARING", ["Plain Dosa", "Masala Dosa", "Onion Dosa", "Idly", "Puri", "Lemon Soda", "Jeera Rice"]);
  assert.equal(scenesOf(big).length, 5);
  assert.equal(scenesOf(big)[0].name, "Plain Dosa, Masala Dosa, Onion Dosa");
  assert.equal(new Set(scenesOf(big).map((scene) => scene.key)).size, 5);
});

test("an order without items still says something true", () => {
  assert.deepEqual(bars(order("PREPARING", [])), ["Making it now: "]);
});

test("words follow the kitchen", () => {
  const spot = "Block B, floor 1", say = (o, extra) => wordsFor(o, undefined, extra);
  assert.equal(say(order("ORDER_PLACED")).sub, "Waiting for the kitchen");
  assert.equal(say(order("ORDER_PLACED", ["Idli"], { pickupAt: "x" }), { clock: (value) => (value ? "1:00 pm" : "") }).sub, "Pickup at 1:00 pm");
  assert.deepEqual([say(order("READY"), { spot }).bar, say(order("READY"), { spot }).sub], ["Food is ready!", spot]);
  assert.equal(say(order("READY", ["Muskmelon Shake"])).stage, "Your order is ready");
  assert.equal(say(order("READY", ["Lemon Soda", "Single Chapathi"])).stage, "Your food is ready");
  assert.equal(say(order("CANCELLED", ["Idly"], { paid: true })).sub, "Tap to see your refund");
});

test("the bar goes round the orders, and round the items only while they are being made", () => {
  const items = ["Chapathi Combo", "Lemon Soda"], a = { ...order("PREPARING", items), id: 1 }, b = { ...order("ORDER_PLACED", items), id: 2 }, c = { ...order("READY", items), id: 3 };
  assert.deepEqual(slidesOf([c, a, b]).map((slide) => slide.key.split("/")[0]), ["3", "1", "1", "2"]);
});

test("the number to call out", () => {
  assert.equal(orderCall(order("READY")), "#42");
  assert.equal(orderCall({ id: 9, orderNumber: "OLD9" }), "#9");
});

test("ready comes first, then the furthest along, then the oldest", () => {
  const at = (id, status, minute) => ({ id, status, createdAt: `2026-12-25T13:0${minute}:00` });
  assert.deepEqual(inOrderOfInterest([at(1, "ORDER_PLACED", 1), at(2, "CANCELLED", 0), at(3, "PREPARING", 3), at(4, "READY", 4), at(5, "PREPARING", 2)]).map((o) => o.id), [4, 5, 3, 1, 2]);
});

test("the gold line creeps but never promises the next step", () => {
  const cooking = (secondsInStatus) => burned({ status: "PREPARING", secondsInStatus });
  assert.ok(cooking(0) > .5 && cooking(600) > cooking(60) && cooking(86400) <= .9);
  assert.ok(burned({ status: "ORDER_PLACED", secondsInStatus: 86400 }) < .5);
  assert.equal(burned({ status: "READY" }), 1);
});

test("each big moment plays once, and a broken store is harmless", () => {
  const box = {}, storage = { getItem: (key) => box[key] ?? null, setItem: (key, value) => { box[key] = value; } };
  assert.equal(hasShown(7, "reveal", storage), false);
  markShown(7, "reveal", storage); markShown(7, "closed", storage);
  assert.ok(hasShown(7, "reveal", storage) && hasShown(7, "closed", storage) && !hasShown(8, "reveal", storage));
  for (let id = 100; id < 140; id++) markShown(id, "ticket", storage);
  assert.equal(Object.keys(JSON.parse(box["bb-live-orders"])).length, 20);
  box["bb-live-orders"] = "nonsense";
  assert.equal(hasShown(7, "reveal", storage), false);
  assert.equal(hasShown(7, "reveal", { getItem() { throw new Error("blocked"); } }), false);
});
