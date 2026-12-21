import test from "node:test";
import assert from "node:assert/strict";
import { layerBox, normalizeMotionArtwork, pieceTrajectories } from "./retailMotionArtwork.js";

const manifest = {
  version: 1,
  palette: { light: "#fde3e1", base: "#f4a39c", deep: "#8f2a22", accent: "#e8483c", glow: "javascript:alert(1)" },
  hero: { url: "/uploads/hero.png", width: 300, height: 500 },
  companions: [{ url: "https://cdn/c1.png", width: 200, height: 260 }, { url: "", width: 10, height: 10 }, { url: "https://cdn/c3.png", width: 1, height: 1 }],
  pieces: Array.from({ length: 10 }, (_, i) => ({ url: `https://cdn/p${i}.png`, width: 80 - i, height: 60 })),
};

test("normalises a manifest, resolving URLs and dropping broken layers", () => {
  const scene = normalizeMotionArtwork(manifest, (url) => (url.startsWith("http") ? url : `https://api${url}`));
  assert.equal(scene.hero.url, "https://api/uploads/hero.png");
  assert.equal(scene.hero.aspect, 0.6);
  assert.deepEqual(scene.companions.map((c) => c.url), ["https://cdn/c1.png", "https://cdn/c3.png"]);
  assert.equal(scene.pieces.length, 7);
  assert.equal(scene.palette.accent, "#e8483c");
  assert.equal(scene.palette.glow, "#f2836f", "unsafe palette values fall back, never reach CSS");
});

test("without a usable hero there is nothing to animate", () => {
  assert.equal(normalizeMotionArtwork(null), null);
  assert.equal(normalizeMotionArtwork({ ...manifest, hero: { url: "x", width: 0, height: 4 } }), null);
});

test("piece trajectories are deterministic per category, distinct, and stay around the hero", () => {
  const pieces = normalizeMotionArtwork(manifest).pieces;
  const a = pieceTrajectories(pieces, "Chips");
  assert.deepEqual(a, pieceTrajectories(pieces, "Chips"));
  assert.notDeepEqual(a.map((p) => p.x), pieceTrajectories(pieces, "Cold Drinks").map((p) => p.x));
  assert.equal(new Set(a.map((p) => `${p.x},${p.y}`)).size, a.length);
  for (const piece of a) {
    assert.ok(Math.hypot(piece.x, piece.y + 10) <= 46, "piece stays around the stage");
    assert.ok(piece.size >= 8 && piece.size <= 17);
    assert.ok(Math.abs(piece.spin) >= 200);
  }
  assert.ok(a.some((p) => p.x < 0) && a.some((p) => p.x > 0), "pieces burst to both sides");
  for (let i = 1; i < a.length; i += 1) assert.ok(a[i].delay > a[i - 1].delay, "pieces leave one after another");
  const tile = pieceTrajectories(pieces, "Chips", { limit: 4, scale: 0.5 });
  assert.equal(tile.length, 4);
  assert.ok(tile.every((p, i) => p.size < a[i].size));
});

test("layer boxes fit tall and wide products without distortion", () => {
  assert.deepEqual(layerBox({ aspect: 0.5 }, 74, 70), { width: 35, height: 70 });
  assert.deepEqual(layerBox({ aspect: 2 }, 74, 70), { width: 74, height: 37 });
});
