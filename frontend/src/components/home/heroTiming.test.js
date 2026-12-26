import test from "node:test";
import assert from "node:assert/strict";
import { createHeroClock, heroCardTime } from "./heroTiming.js";

function clock() {
  let t = 0, job = null, moves = 0;
  const hero = createHeroClock(() => { moves += 1; }, { now: () => t, later: (run, ms) => (job = { run, at: t + ms }), cancel: (j) => { if (j && j === job) job = null; } });
  return { hero, moves: () => moves, pass(ms) { const end = t + ms; if (job && job.at <= end) { const { run, at } = job; t = at; job = null; run(); } t = end; } };
}

test("each card stays only as long as its own animation", () => {
  const time = (c) => heroCardTime({ animationPreset: "PREMIUM_REVEAL", ...c });
  const preorder = time({ targetType: "CAMPAIGN", targetId: "preorder" }), combo = time({ targetType: "COMBO" }), party = time({ targetType: "PARTY_ORDER" }), wall = time({ targetType: "CAMPAIGN", targetId: "wall" });
  assert.ok(preorder > 3300 && preorder < 4300, "leaves with the dish uncovered");
  assert.ok(combo > 4200 && combo < 5000, "leaves just after the last sparkle");
  assert.ok(party > 5000 && party < 6100, "lets the confetti fall");
  assert.ok(wall > 3000 && wall < 4500);
  assert.equal(heroCardTime({ targetType: "COMBO", animationPreset: "NONE" }), 4000);
  assert.equal(heroCardTime(undefined), 4000);
});

test("a touch or page scroll never stops the cards", () => {
  const c = clock();
  c.hero.start(4000); c.pass(3000);
  c.hero.hold("touch"); c.pass(9000); assert.equal(c.moves(), 0, "waits under the finger");
  c.hero.release("touch"); c.pass(600); assert.equal(c.moves(), 1, "moves on soon after, without a second full wait");
});

test("a card that replays gets its full time again", () => {
  const c = clock();
  c.hero.start(4000); c.pass(3000); c.hero.hold("away"); c.pass(5000);
  c.hero.release("away", true); c.pass(3900); assert.equal(c.moves(), 0); c.pass(200); assert.equal(c.moves(), 1);
});

test("every hold must end before it moves, and stop is final", () => {
  const c = clock();
  c.hero.start(1000); c.hero.hold("a"); c.hero.hold("b"); c.hero.release("a"); c.pass(5000); assert.equal(c.moves(), 0);
  c.hero.release("b"); c.hero.stop(); c.pass(5000); assert.equal(c.moves(), 0);
});
