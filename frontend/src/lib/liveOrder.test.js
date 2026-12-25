import test from "node:test";
import assert from "node:assert/strict";
import { burned, hasShown, inOrderOfInterest, markShown, orderCall, showFor, wordsFor } from "./liveOrder.js";

const order = (status, names = ["Mini Meals"], extra = {}) => ({
  id: 7, orderNumber: "MEENAKSHI_TOWERS-20261225-0042", status, locationName: "Meenakshi Towers", createdAt: "2026-12-25T13:00:00",
  items: names.map((item) => (typeof item === "string" ? { name: item, quantity: 1, imageUrl: "/x.webp" } : { quantity: 1, imageUrl: "/x.webp", ...item })), ...extra,
});
const kind = (...items) => showFor(order("PREPARING", items)).kind;

test("the show fits the food", () => {
  assert.equal(kind("Mini Meals"), "pan");
  assert.equal(kind("Muskmelon Shake"), "cold");
  assert.equal(kind({ name: "Masala Chai", category: "Beverages" }), "cup");
  assert.equal(kind("Cold Coffee"), "cold");
  assert.equal(kind({ name: "Sweet Lime", category: "Fresh Juices" }), "cold");
  assert.equal(kind("Masala Dosa"), "tawa");
  assert.equal(kind({ name: "Coca-Cola Can", packed: true }), "pack");
});

test("cooked food leads a mixed order", () => {
  assert.equal(kind("Muskmelon Shake", "Mini Meals"), "pan");
  assert.equal(kind("Masala Dosa", "Masala Chai"), "tawa");
  assert.equal(kind({ name: "Oreo", packed: true }, "Masala Chai"), "cup");
});

test("no photo means the closed lid, never someone else's food", () => {
  assert.deepEqual(showFor(order("PREPARING", [{ name: "Masala Dosa", imageUrl: null }])), { kind: "lid", photo: null, of: "tawa" });
  assert.equal(wordsFor(order("PREPARING", [{ name: "Masala Dosa", imageUrl: null }])).bar, "On the tawa now");
});

test("words follow the kitchen", () => {
  const spot = "Block B, floor 1";
  assert.equal(wordsFor(order("ORDER_PLACED")).sub, "Waiting for the kitchen");
  assert.equal(wordsFor(order("ORDER_PLACED", ["Idli"], { pickupAt: "x" }), { clock: (value) => (value ? "1:00 pm" : "") }).sub, "Pickup at 1:00 pm");
  assert.equal(wordsFor(order("PREPARING")).bar, "Cooking now");
  assert.deepEqual([wordsFor(order("READY"), { spot }).bar, wordsFor(order("READY"), { spot }).sub], ["Food is ready!", spot]);
  assert.equal(wordsFor(order("READY", ["Muskmelon Shake"])).stage, "Your order is ready");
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
