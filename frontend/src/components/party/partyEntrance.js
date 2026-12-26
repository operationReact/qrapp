import { coverRadius, shouldPlay, starPoints } from "@/lib/comicStar";
import "@/styles/party-entrance.css";

/**
 * The comic-book way into the party page. A burst grows from the finger until it covers the screen, a comic page
 * lands panel by panel, "Let's party!" slams down on it, and a star opens onto the party page.
 *
 * It is laid over the app and taken away again: neither page knows about it.
 */

const COVER = 430, OPEN = 620, SHOW = 1150, LONGEST = 3200;
const PICTURES = ["burger", "platter", "balloon-gold", "balloon-rose", "fries", "guest-1", "guest-3", "guest-4"].map((name) => `/hero-cards/${name}.webp`);

let tap = { x: 0, y: 0, at: -1e9 }, backAt = -1e9, playing = null;
const clock = () => performance.now();
if (typeof window !== "undefined") {
  window.addEventListener("click", (event) => { tap = { x: event.clientX, y: event.clientY, at: clock() }; }, true);
  window.addEventListener("popstate", () => { backAt = clock(); }, true);
}

function warm() {
  PICTURES.forEach((src) => { new Image().src = src; });
  document.fonts?.load?.('800 40px "Anek Latin Hero"').catch(() => {});
}

const burst = (x, y, size, fill, word, turn) => `<g transform="translate(${x} ${y}) rotate(${turn})"><polygon points="${starPoints(0, 0, size).join(",").replaceAll("px", "")}" fill="${fill}" stroke="#1d1030" stroke-width="4" stroke-linejoin="round"/><text y="${size * .15}" font-size="${size * .5}">${word}</text></g>`;
const picture = (name, className) => `<img class="${className}" src="/hero-cards/${name}.webp" alt="" draggable="false">`;
const MARKUP = `
<div class="pe-hit pe-ink"></div><div class="pe-hit pe-pink"></div>
<div class="pe-hit pe-world"><div class="pe-rays"></div>
  <div class="pe-panel p1"><div><i></i>${picture("balloon-gold", "a")}${picture("balloon-rose", "b")}${picture("balloon-gold", "c")}</div></div>
  <div class="pe-panel p2"><div><i></i>${picture("burger", "a")}${picture("fries", "b")}</div></div>
  <div class="pe-panel p3"><div><i></i>${picture("guest-1", "a")}${picture("guest-3", "b")}${picture("guest-4", "c")}</div></div>
  <div class="pe-panel p4"><div><i></i>${picture("platter", "a")}</div></div>
  <svg class="pe-pop one" viewBox="-70 -70 140 140">${burst(0, 0, 58, "#ffd23d", "POP!", -12)}</svg>
  <svg class="pe-pop two" viewBox="-70 -70 140 140">${burst(0, 0, 58, "#fff", "YUM!", 10)}</svg>
</div>
<svg class="pe-title" viewBox="-190 -160 380 320"><polygon class="s" points="${starPoints(9, 11, 164, .1).join(",").replaceAll("px", "")}"/><polygon class="f" points="${starPoints(0, 0, 164, .1).join(",").replaceAll("px", "")}"/><g transform="rotate(-7)"><text class="d" x="4" y="-3" font-size="76">LET’S</text><text x="0" y="-8" font-size="76">LET’S</text><text class="d" x="5" y="75" font-size="98">PARTY!</text><text class="p" x="0" y="69" font-size="98">PARTY!</text></g></svg>
<div class="pe-bits">${Array.from({ length: 22 }, (_, i) => `<b style="--a:${i * 137 % 360}deg;--d:${34 + i * 29 % 40}vmin;--c:${["#ffd23d", "#e8365d", "#2fb4e9", "#fff", "#3fbf7f"][i % 5]};--t:${i % 4 * 35}ms"></b>`).join("")}</div>`;

const polygon = (points) => `polygon(${points.join(",")})`;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function play({ x, y }) {
  const width = window.innerWidth, height = window.innerHeight, cx = width / 2, cy = height / 2;
  const from = x || y ? { x, y } : { x: cx, y: cy }, radius = coverRadius(from.x, from.y, width, height);
  const node = document.createElement("div");
  node.className = "pe";
  node.setAttribute("aria-hidden", "true");
  node.dataset.testid = "party-entrance";
  node.innerHTML = MARKUP;
  document.body.append(node);

  let skip; const skipped = new Promise((resolve) => { skip = resolve; });
  node.addEventListener("click", (event) => { event.stopPropagation(); skip(); });

  const small = polygon(starPoints(from.x, from.y, 4)), big = polygon(starPoints(from.x, from.y, radius, .5));
  const grown = [...node.querySelectorAll(".pe-hit")].map((layer, i) => layer.animate({ clipPath: [small, big] }, { duration: COVER - 90, delay: i * 45, easing: "cubic-bezier(.45,.05,.6,1)", fill: "both" }));
  const covered = Promise.race([Promise.all(grown.map((a) => a.finished)), wait(COVER + 250)]).then(() => { node.classList.add("is-covered"); });

  const finish = async () => {
    await covered;
    await Promise.race([wait(SHOW), skipped]);
    // The next page may still be arriving: stay until it is there, but never for long.
    const end = clock() + LONGEST - COVER - SHOW;
    while (!document.querySelector('[data-testid="party-planner"]') && clock() < end) await wait(40);
    grown.forEach((a) => a.cancel());
    const frame = [`0px 0px`, `${width}px 0px`, `${width}px ${height}px`, `0px ${height}px`, `0px 0px`];
    const hole = (r, turn) => { const star = starPoints(cx, cy, r, turn); return `polygon(evenodd,${[...frame, ...star, star[0], frame[0]].join(",")})`; };
    const far = coverRadius(cx, cy, width, height);
    node.classList.add("is-open");
    // Three holes, each a step behind the last, leave a comic outline round the star as it opens.
    const opened = [...node.querySelectorAll(".pe-hit")].map((layer, i) => layer.animate({ clipPath: [hole(.1, 0), hole(far, .5)] }, { duration: OPEN - 100, delay: (2 - i) * 50, easing: "cubic-bezier(.6,0,.75,.5)", fill: "both" }));
    await Promise.race([Promise.all(opened.map((a) => a.finished)), wait(OPEN + 300)]);
  };
  finish().catch(() => {}).finally(() => { node.remove(); playing = null; });
  return covered;
}

/** For the party page's `beforeLoad`. Holds the old page until the burst covers it. Nothing here may ever stop the page from opening. */
export function partyEntrance({ preload, cause }) {
  if (typeof window === "undefined" || typeof Element.prototype.animate !== "function") return undefined;
  try {
    if (preload) { warm(); return undefined; }
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (playing || !shouldPlay({ preload, cause, now: clock(), tapAt: tap.at, backAt, calm })) return undefined;
    playing = play(tap);
    return playing.catch(() => {});
  } catch { playing = null; return undefined; }
}
