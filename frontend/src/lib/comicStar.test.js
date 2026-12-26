import test from "node:test";
import assert from "node:assert/strict";
import { coverRadius, shouldPlay, starPoints } from "./comicStar.js";

test("a comic star keeps its number of corners and covers the whole screen from any tap", () => {
  assert.equal(starPoints(10, 10, 4).length, starPoints(200, 400, 900, .5).length);
  for (const [x, y] of [[0, 0], [195, 700], [390, 844]]) {
    const corners = starPoints(x, y, coverRadius(x, y, 390, 844), .5).map((p) => p.split(" ").map(parseFloat));
    const shortest = Math.min(...corners.map(([a, b]) => Math.hypot(a - x, b - y)));
    const farthest = Math.max(...[[0, 0], [390, 0], [0, 844], [390, 844]].map(([a, b]) => Math.hypot(a - x, b - y)));
    assert.ok(shortest >= farthest, `${x},${y}`);
  }
});

test("the party opening plays only after a tap into the page", () => {
  const tapped = { preload: false, cause: "enter", now: 5000, tapAt: 4900, backAt: -1e9, calm: false };
  assert.equal(shouldPlay(tapped), true);
  for (const change of [{ preload: true }, { cause: "stay" }, { tapAt: 1000 }, { backAt: 4950 }, { calm: true }]) assert.equal(shouldPlay({ ...tapped, ...change }), false);
});
