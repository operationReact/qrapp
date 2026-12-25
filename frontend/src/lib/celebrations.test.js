import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { MORE_DISHES, SCENES, TABLE_DISHES, clock, monthDays, partyName, pictureOf, sceneOf, seats, served, skyOf } from "./celebrations.js";
import { PARTY_KINDS } from "./wall.js";

const file = (path) => existsSync(new URL(`../../public${path}`, import.meta.url));
test("every kind of party has its own drawing", () => {
  assert.equal(new Set(PARTY_KINDS.map((kind) => sceneOf(kind.value))).size, 8);
  for (const scene of SCENES) assert.ok(file(`/party/${scene}.svg`) && file(`/party/still/${scene}.svg`), scene);
  for (const [name, scene] of [["Office lunch", "office"], ["Team lunch", "office"], ["Reception", "wedding"], ["Griha Pravesh puja", "housewarming"], ["Naming ceremony", "baby"], ["", "other"], [null, "other"]]) assert.equal(sceneOf(name), scene, name);
  assert.deepEqual(["Corporate", "Other", "", "Birthday Event", "Baby Shower"].map(partyName), ["Office party", "Party", "Party", "Birthday", "Baby shower"]);
});
test("a vegetarian dish never gets the picture with chicken, and the other way round", () => {
  for (const dish of [...TABLE_DISHES, ...MORE_DISHES]) assert.ok(file(pictureOf(dish)), dish);
  for (const dish of ["Veg Biryani", "Biryani", "Paneer Butter Masala", "Dal Makhani"]) assert.doesNotMatch(pictureOf(dish), /handi/);
  assert.match(pictureOf("Chicken Biryani"), /handi/);
  for (const dish of ["Chicken Curry", "Chicken Tikka", "Mutton Biryani", "Egg Curry", "Gulab Jamun"]) assert.equal(pictureOf(dish), "/party/dish.svg", dish);
});
test("the table fills up with guests and dishes but never spills over", () => {
  assert.deepEqual([10, 60, 5000].map((n) => seats(n).front.length + seats(n).back.length), [3, 10, 13]);
  for (const n of [1, 3, 5, 8, 14]) { const list = served(Array.from({ length: n }, (_, i) => `Dish ${i}`)); assert.equal(list.length, Math.min(8, n)); for (const d of list) assert.ok(Math.abs(d.x) + d.w / 2 <= 215, `${n}: ${d.x}`); }
});
test("the calendar starts on Monday and only takes days still to come", () => {
  const days = monthDays(2027, 0, new Date(2027, 0, 5, 10)); assert.equal(days.length % 7, 0); assert.equal(days.findIndex((d) => d?.day === 1), 4); // 1 January 2027 is a Friday
  assert.equal(days.find((d) => d?.day === 5).off, true); assert.equal(days.find((d) => d?.day === 6).off, false); assert.equal(days.find((d) => d?.day === 6).value, "2027-01-06"); assert.equal(days.filter(Boolean).length, 31);
  assert.deepEqual(["13:00", "17:00", "19:00", "02:00", ""].map(skyOf), ["day", "dusk", "night", "night", "day"]); assert.deepEqual(["13:00", "00:15", "19:30"].map(clock), ["1 pm", "12:15 am", "7:30 pm"]);
});
