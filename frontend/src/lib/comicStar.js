const SPIKES = 15;
const JITTER = [1, .92, 1.06, .95, 1.02, .9, 1.05];

/** The corners of a jagged comic star, as "x y" pairs in pixels. Always the same number, so one star can grow into another. */
export function starPoints(x, y, radius, turn = 0) {
  return Array.from({ length: SPIKES * 2 }, (_, i) => {
    const angle = turn + i * Math.PI / SPIKES, reach = radius * (i % 2 ? .72 : JITTER[(i / 2) % JITTER.length]);
    return `${(x + Math.cos(angle) * reach).toFixed(1)}px ${(y + Math.sin(angle) * reach).toFixed(1)}px`;
  });
}

/** How big a star at this point must be to cover the whole screen, dents included. */
export const coverRadius = (x, y, width, height) => Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) / .7 + 8;

/** Only when someone has just tapped to come here: not on a reload, a preload, the back button, or a step inside the page. */
export const shouldPlay = ({ preload, cause, now, tapAt, backAt, calm }) => !preload && cause === "enter" && !calm && now - tapAt < 900 && now - backAt > 900;
