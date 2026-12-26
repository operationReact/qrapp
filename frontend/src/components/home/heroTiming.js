import { resolveCampaignScene } from "./campaignScenes.js";

// How long each hero card stays: until its own animation has finished, plus a short beat to read it.
// Pre-order leaves while the dish is still uncovered, before its loop closes the lid again.
const CARD_MS = Object.freeze({ preorder: 4100, combo: 4700, party: 5600, wall: 3800 });
const STILL_CARD_MS = 4000;
const SOON_MS = 500;

export function heroCardTime(campaign) {
  if (!campaign || campaign.animationPreset === "NONE") return STILL_CARD_MS;
  return CARD_MS[resolveCampaignScene(campaign)?.key] ?? STILL_CARD_MS;
}

/**
 * Moves the hero on when a card's time is up. Anything that needs the card to wait holds it by name;
 * nothing but the pause button (or reduced motion) stops it for good.
 */
export function createHeroClock(next, { now = () => performance.now(), later = setTimeout, cancel = clearTimeout } = {}) {
  const holds = new Set();
  let time = 0, due = 0, timer = null;
  const wait = () => {
    cancel(timer); timer = null;
    if (time > 0 && holds.size === 0) timer = later(next, Math.max(due - now(), SOON_MS));
  };
  return {
    /** A card has started from the beginning. */
    start(cardTime = time) { time = cardTime; due = now() + time; wait(); },
    hold(why) { holds.add(why); wait(); },
    /** `again` when the card replays from the start; otherwise it only gets the time it had left. */
    release(why, again = false) { if (!holds.delete(why)) return; if (again) due = now() + time; wait(); },
    stop() { cancel(timer); timer = null; time = 0; },
  };
}
