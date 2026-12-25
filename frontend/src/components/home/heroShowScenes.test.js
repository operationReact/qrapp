import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { COMBO_REELS, PARTY_DISHES, PARTY_GUESTS, SHOW_SETTLED_MS, heroArt } from "./heroShowScenes.js";

const file = (path) => new URL("../../../public" + path, import.meta.url);
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("every picture the hero cards use exists and the set stays light", () => {
  const names = new Set([...PARTY_DISHES.map((d) => d[0]), ...PARTY_GUESTS.map((g) => `guest-${g[0]}`), ...PARTY_GUESTS.filter((g) => g[5]).map((g) => `arm-${g[0]}`), ...COMBO_REELS.flat().map((c) => c[0]), "balloon-gold", "balloon-rose"]);
  let total = 0;
  for (const name of names) {
    const bytes = readFileSync(file(heroArt(name)));
    assert.equal(bytes.subarray(8, 12).toString(), "WEBP", name);
    total += bytes.length;
  }
  assert.ok(total < 300_000, `hero artwork is ${total} bytes`);
  assert.ok(statSync(file("/hero-cards/anek-latin-800.woff2")).size < 15_000);
});

test("the party starts small and finishes full before the slide changes", () => {
  assert.equal(PARTY_DISHES.filter((d) => d[4] === 0).length, 1);
  assert.equal(PARTY_GUESTS.filter((g) => g[4] === 0).length, 2);
  for (const [, , , , delay] of [...PARTY_DISHES, ...PARTY_GUESTS]) assert.ok(delay + 620 < 3000);
  assert.ok(SHOW_SETTLED_MS > 6000);
});

test("the combo always ends on one main, one side and one drink", () => {
  assert.deepEqual(COMBO_REELS.map((r) => r.length), [3, 3, 3]);
  assert.deepEqual(COMBO_REELS.map((r) => r[2][1]), ["Burger", "Fries", "Juice"]);
});

test("the cards use the shared title font, honour reduced motion and keep admin artwork", () => {
  const css = read("../../styles/hero-show.css"), scene = read("./CampaignMotionScene.jsx"), card = read("./HeroShow.jsx");
  assert.match(css, /Anek Latin Hero.*font-display:swap/s);
  assert.match(scene, /!customReady&&!showFailed/);
  assert.match(card, /settle\(\)/);
});

test("no two source files differ only by capital letters (Mac builds treat them as one)", () => {
  const seen = new Map(), clashes = [];
  for (const path of readdirSync(new URL("../../", import.meta.url), { recursive: true })) {
    if (!/\.(jsx?|tsx?)$/.test(path) || /\.test\./.test(path)) continue;
    const bare = path.replace(/\.[^.]+$/, ""), key = bare.toLowerCase(), other = seen.get(key);
    if (other && other !== bare) clashes.push(`${other} / ${bare}`);
    seen.set(key, bare);
  }
  assert.deepEqual(clashes, []);
});
