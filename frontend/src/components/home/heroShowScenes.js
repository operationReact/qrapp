// The two animated hero cards. Everything is drawn on a 360 x 283 board that
// HeroShow.jsx scales to the screen; the top 100 belongs to location and search.
// Only transform and opacity move, so phones can run it on the compositor.
export const SHOW_SETTLED_MS = 6200;
const ART = "/hero-cards/";
export const heroArt = (name) => `${ART}${name}.webp`;

export const PARTY_DISHES = [
  // sprite, centre x, bottom y, width, lands at (0 = already on the table)
  ["dosa", 84, 252, 74, 1600], ["platter", 172, 250, 88, 1200], ["handi", 261, 249, 68, 0],
  ["burger", 20, 256, 72, 1900], ["platter", 330, 262, 84, 1450], ["pan", 128, 268, 70, 1780],
  ["curry", 216, 265, 42, 1350], ["raita", 270, 268, 34, 1500], ["curry", 62, 268, 36, 2050],
];
export const PARTY_GUESTS = [
  // sprite, x, feet y, width, pops up at (0 = already there), raises a glass
  [3, 165, 203, 36, 1250], [5, 201, 198, 36, 1400], [1, 261, 204, 38, 1150], [2, 283, 193, 36, 1500], [4, 322, 200, 36, 1650], [0, 356, 206, 36, 1900],
  [2, 146, 229, 45, 1750, 1], [4, 182, 227, 47, 950, 1], [0, 219, 228, 49, 0, 1], [1, 304, 228, 49, 0, 1], [5, 340, 227, 47, 1050, 1],
];
// Extra company for wide screens, either side of the phone layout.
const WIDE_DISHES = [["platter", -62, 250, 88, 1500], ["pan", -130, 264, 76, 1900], ["dosa", -205, 251, 78, 1750], ["curry", -20, 268, 40, 2000], ["handi", -285, 250, 68, 2150], ["raita", -170, 268, 34, 2100], ["platter", -370, 256, 88, 2250],
  ["pan", 412, 262, 76, 1650], ["dosa", 486, 251, 78, 1800], ["curry", 452, 268, 40, 1950], ["handi", 560, 250, 68, 2100], ["platter", 640, 258, 88, 2250]];
const WIDE_GUESTS = [[1, 402, 226, 47, 1800, 1], [3, 440, 228, 48, 1950], [0, 480, 226, 47, 2050, 1], [4, 520, 228, 48, 2150], [5, 560, 226, 47, 2250, 1]];

export const COMBO_REELS = [
  [["dosa", "Dosa", 50], ["pan", "Biryani", 52], ["veg-burger", "Burger", 48]],
  [["curry", "Curry", 48], ["raita", "Raita", 46], ["fries", "Fries", 43]],
  [["juice", "Orange", 40], ["berry", "Berry", 40], ["juice", "Juice", 40]],
];
const COMBO_FINAL = [[211, 239, 94], [267, 241, 62], [320, 238, 70]]; // centre x, bottom y, width
const COMBO_STOPS = [1350, 1800, 2250];

const OUT = "cubic-bezier(.2,.8,.25,1)", IN_OUT = "cubic-bezier(.65,0,.3,1)", BACK = "cubic-bezier(.3,1.5,.5,1)";
const seeded = (i, n) => (((Math.sin((i + 1) * n) * 43758.5) % 1) + 1) % 1;

function tools(onArtworkError) {
  const animations = [], images = [];
  const el = (parent, className, css = "", html = "") => {
    const node = document.createElement("div");
    node.className = className; node.style.cssText = css; node.innerHTML = html;
    parent.append(node);
    return node;
  };
  const img = (parent, name, width, css = "") => {
    const node = new Image();
    node.decoding = "async"; node.alt = ""; node.draggable = false;
    node.style.cssText = `width:${width}px;height:auto;${css}`;
    node.onerror = () => onArtworkError?.();
    node.src = heroArt(name);
    images.push(node); parent.append(node);
    return node;
  };
  const move = (node, frames, delay, duration, easing = "linear", options = {}) => {
    const animation = node.animate(frames, { delay, duration, easing, fill: "both", ...options });
    animation.pause(); animations.push(animation);
  };
  const idle = (node, frames, delay, duration) => move(node, frames, delay, duration, "ease-in-out", { iterations: Infinity, direction: "alternate", fill: "none" });
  const steam = (parent, x, y, delay) => {
    for (let i = 0; i < 2; i++) {
      const wisp = el(parent, "hs-steam", `left:${x + i * 13}px;top:${y}px`, '<svg viewBox="0 0 16 34" width="16" height="34" fill="none" stroke="#fff3dc" stroke-width="2.5" stroke-linecap="round"><path d="M8 32C1 25 14 20 8 13S5 5 9 2"/></svg>');
      move(wisp, [{ opacity: 0, transform: "translateY(10px) scaleY(.6)" }, { opacity: .55, offset: .35 }, { opacity: 0, transform: "translateY(-14px) scaleY(1.15)" }], delay + i * 900, 2200, "linear", { iterations: Infinity });
    }
  };
  return { el, img, move, idle, steam, animations, images };
}

/* Party Orders: one pot and two friends, then the whole gang and a full table. */
function buildParty(root, { el, img, move, idle, steam }, wide) {
  move(el(root, "hs-glow"), [{ opacity: .25 }, { opacity: .5, offset: .5 }, { opacity: .9 }], 0, 2700, "ease-in");

  const spans = wide ? [-3, -2, -1, 0, 1, 2, 3] : [0];
  spans.forEach((n) => {
    const line = el(root, "hs-lights", `left:${n * 360}px`, '<svg width="360" height="283" fill="none" stroke="#2a0a14" stroke-width="1.2"><path d="M0 102Q90 128 180 104T360 102"/></svg>');
    [12, 42, 72, 102, 132, 166, 200, 236, 270, 304, 338].forEach((x, i) => {
      const y = i < 6 ? 101 + 13.6 * Math.sin(((x + 5) / 185) * Math.PI) : 101 - 3 * Math.sin(((x - 180) / 185) * Math.PI);
      const lit = el(el(line, "hs-bulb", `left:${x - 3}px;top:${y}px`), "hs-bulb-lit");
      move(lit, [{ opacity: 0 }, { opacity: 1, offset: .4 }, { opacity: .6, offset: .6 }, { opacity: 1 }], 1700 + i * 70, 420);
      idle(lit, [{ opacity: 1 }, { opacity: .62 }], 3200 + i * 170, 900);
    });
  });
  [["rose", 336, 126, 34, 1500], ["gold", 311, 139, 30, 1700], ["rose", 176, 139, 24, 1950]].forEach(([name, x, y, w, delay], i) => {
    const rise = el(root, "", `left:${x - w / 2}px;top:${y}px;width:${w}px`), sway = el(rise, "", "left:0;top:0", `<svg style="left:${w / 2 - 3}px;top:${w * 1.2}px" width="8" height="70" fill="none" stroke="#f2cf8699"><path d="M3 0Q8 22 3 40T4 70"/></svg>`);
    img(sway, `balloon-${name}`, w);
    move(rise, [{ transform: "translateY(170px)" }, { transform: "none" }], delay, 1500, OUT);
    idle(sway, [{ transform: "rotate(-3deg)" }, { transform: "translateY(-4px) rotate(4deg)" }], delay + 1400, 1700 + i * 200);
  });

  const world = el(root, "hs-world");
  move(world, [{ transform: "translate(-6px,-26px) scale(1.75)" }, { transform: "translate(-6px,-26px) scale(1.75)", offset: .22 }, { transform: "none" }], 0, 2300, IN_OUT);
  [...PARTY_GUESTS, ...(wide ? WIDE_GUESTS : [])].forEach(([k, x, y, w, delay, toast], i) => {
    const h = (w * 270) / 220, person = el(world, "hs-from-feet", `left:${x - w / 2}px;top:${y - h}px;width:${w}px;height:${h}px`), body = el(person, "hs-from-feet", "inset:0");
    if (toast) {
      const aw = (w * 90) / 220, arm = el(body, "", `left:${w * .68}px;top:${-w * .24}px;width:${aw}px;height:${(w * 250) / 220}px;transform-origin:45% 84%`);
      img(arm, `arm-${k}`, aw);
      move(arm, [{ transform: "translateY(12px) rotate(150deg)" }, { transform: "rotate(-10deg)", offset: .75 }, { transform: "rotate(6deg)" }], 2500 + i * 45, 700, OUT);
      idle(arm, [{ transform: "rotate(6deg)" }, { transform: "rotate(-5deg)" }], 3250 + i * 45, 700 + i * 30);
    }
    img(body, `guest-${k}`, w);
    if (delay) move(person, [{ transform: `translateY(${h + 14}px)` }, { transform: "none" }], delay, 620, BACK);
    idle(body, [{ transform: "rotate(-1.5deg)" }, { transform: "translateY(-2.5px) rotate(1.5deg)" }], 700 + i * 130, 760 + i * 37);
  });
  el(world, "hs-table");
  [...PARTY_DISHES, ...(wide ? WIDE_DISHES : [])].forEach(([name, x, y, w, delay]) => {
    const shade = el(world, "hs-shade", `left:${x - w * .48}px;top:${y - 6}px;width:${w * .96}px`), dish = el(world, "hs-from-feet", `left:${x - w / 2}px;top:0;width:${w}px;height:${y}px`);
    img(dish, name, w, "bottom:0;left:0");
    if (delay) {
      move(dish, [{ transform: "translateY(-64px)", opacity: 0, easing: "cubic-bezier(.5,0,.9,.6)" }, { opacity: 1, offset: .25 }, { transform: "scale(1.07,.88)", offset: .6, easing: "ease-out" }, { transform: "translateY(-5px) scale(.98,1.03)", offset: .78, easing: "ease-in" }, { transform: "none", opacity: 1 }], delay, 620);
      move(shade, [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "none" }], delay + 120, 280);
    }
  });
  steam(world, 244, 160, 300);

  const colors = ["#ffd98f", "#ff7d9c", "#fff6ea", "#7fd6c2", "#f2a13c"];
  for (let i = 0; i < 40; i++) {
    const left = i % 2, dx = (left ? 1 : -1) * (14 + seeded(i, 12.9) * 150), up = 60 + seeded(i, 78.2) * 55, spin = 200 + seeded(i, 9) * 500;
    const bit = el(root, "hs-confetti", `left:${left ? 160 : 356}px;top:214px;width:${3 + seeded(i, 3) * 3}px;height:${6 + seeded(i, 5) * 4}px;background:${colors[i % 5]}`);
    move(bit, [{ transform: "scale(0)", opacity: 1, easing: "cubic-bezier(.1,.7,.4,1)" }, { transform: `translate(${dx * .7}px,${-up}px) rotate(${spin}deg) rotateX(${spin}deg)`, opacity: 1, offset: .32, easing: "ease-in" }, { transform: `translate(${dx}px,60px) rotate(${spin * 2}deg) rotateX(${spin * 2}deg)`, opacity: 0 }], 2700 + seeded(i, 4) * 260, 2200 + seeded(i, 6) * 900);
  }
  el(root, "hs-copy-shade");
  const count = el(root, "hs-count", "", `<span class="hs-count-window"><span class="hs-count-roll">${[10, 20, 30, 40, 50].map((n) => `<i>${n}</i>`).join("")}</span></span> guests`);
  move(count.querySelector(".hs-count-roll"), [{ transform: "translateY(0)" }, { transform: "translateY(-120px)" }], 950, 1750, "steps(4,start)");
  move(count, [{ transform: "none" }, { transform: "scale(1.16)", offset: .4 }, { transform: "none" }], 2550, 420, "ease-out", { fill: "none" });
}

/* Combo Deals: roll a main, a side and a drink; they lock into one meal. */
function buildCombo(root, { el, img, move, idle }) {
  const rays = el(root, "hs-rays");
  move(rays, [{ opacity: .25 }, { opacity: 1 }], 2700, 500);
  move(rays, [{ transform: "none" }, { transform: "rotate(360deg)" }], 0, 60000, "linear", { iterations: Infinity });
  move(el(root, "hs-card"), [{ opacity: 0, transform: "scale(.7,.8)" }, { opacity: 1, transform: "scale(1.04)", offset: .6 }, { opacity: 1, transform: "none" }], 2620, 460, OUT);
  COMBO_REELS.forEach((choices, k) => {
    const win = el(root, "hs-window", `left:${164 + k * 67.5}px`), reel = el(win, "hs-reel"), cells = 7;
    let winner;
    for (let i = 0; i < cells; i++) {
      const [name, label, w] = choices[(i + 2) % 3], cell = el(reel, "hs-cell", `top:${i * 104}px`, `<span>${label}</span>`);
      winner = el(cell, "", `left:${27.5 - w / 2}px;top:0;width:${w}px;height:80px`);
      img(winner, name, w, "bottom:0;left:0");
    }
    const end = -(cells - 1) * 104;
    move(win, [{ opacity: 0, transform: "translateY(26px) scale(.9)" }, { opacity: 1, transform: "none" }], 60 + k * 90, 420, OUT);
    move(reel, [{ transform: "translateY(0)", easing: "cubic-bezier(.35,0,.35,1)" }, { transform: `translateY(${end - 9}px)`, offset: .86, easing: "ease-out" }, { transform: `translateY(${end}px)` }], 350 + k * 60, COMBO_STOPS[k] - 350 - k * 60);
    move(winner, [{ opacity: 1 }, { opacity: 0 }], 2500, 1);
    move(win, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translate(${(1 - k) * 34}px,14px) scale(.9)` }], 2520, 300, "ease-in", { fill: "forwards" });
  });
  [0, 1].forEach((k) => {
    const plus = el(root, "hs-plus", `left:${216.25 + k * 67.5}px`);
    move(plus, [{ transform: "scale(0)" }, { transform: "scale(1)" }], 480 + k * 110, 320, BACK);
    move(plus, [{ transform: "scale(1)" }, { transform: "scale(0)" }], 2420, 200, "ease-in", { fill: "forwards" });
  });
  [2, 1, 0].forEach((k) => {
    const [name, , small] = COMBO_REELS[k][2], [x, y, w] = COMBO_FINAL[k], q = small / w, dx = 191.5 + k * 67.5 - x, dy = 201 - y;
    const shade = el(root, "hs-shade", `left:${x - w * .46}px;top:${y - 6}px;width:${w * .92}px`), dish = el(root, "hs-from-feet", `left:${x - w / 2}px;top:0;width:${w}px;height:${y}px;z-index:${k === 2 ? 4 : 5}`), sway = el(dish, "hs-from-feet", "inset:0");
    img(sway, name, w, "bottom:0;left:0");
    move(dish, [{ opacity: 0 }, { opacity: 1 }], 2499, 1);
    move(dish, [{ transform: `translate(${dx}px,${dy}px) scale(${q})` }, { transform: `translate(${dx * .4}px,${dy - 20}px) scale(${q + (1 - q) * .75})`, offset: .45, easing: "ease-in" }, { transform: "scale(1.07,.91)", offset: .72, easing: "ease-out" }, { transform: "translateY(-4px) scale(.98,1.03)", offset: .86 }, { transform: "none" }], 2500 + k * 70, 700, "ease-out");
    move(shade, [{ opacity: 0 }, { opacity: .8 }], 2950 + k * 70, 200);
    idle(sway, [{ transform: "none" }, { transform: `translateY(-2.5px) rotate(${[-1, 1, 1.5][k]}deg)` }], 3900 + k * 220, 1300 + k * 150);
  });
  const tag = el(root, "hs-tag", "", "1 combo, 1 price");
  move(tag, [{ transform: "scale(0)" }, { transform: "none" }], 3250, 420, BACK);
  move(tag, [{ transform: "none" }, { transform: "scale(1.06)", offset: .12 }, { transform: "none", offset: .24 }, { transform: "none" }], 4300, 2200, "ease-in-out", { iterations: Infinity, fill: "none" });
  [[166, 150], [350, 134], [238, 128], [346, 214]].forEach(([x, y], i) => {
    const spark = el(root, "hs-spark", `left:${x - 7}px;top:${y - 7}px`);
    move(spark, [{ transform: "scale(0)" }, { transform: "scale(1.3) rotate(45deg)", offset: .5 }, { transform: "scale(0) rotate(90deg)" }], 3150 + i * 130, 620);
  });
}

// Builds a card into `host`. Returned controls: play from the start, or rest on
// the finished picture (used when hidden, off screen or with reduced motion).
export function mountHeroShow(host, kind, { wide = false, copy = [], onArtworkError, onStart } = {}) {
  const kit = tools(onArtworkError);
  host.replaceChildren();
  (kind === "party" ? buildParty : buildCombo)(host, kit, wide);
  const picture = kit.animations.length;
  copy.forEach((node, i) => kit.move(node, [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], 80 + i * 110, 460, OUT));
  let run = 0;
  // Endless idle movement stops completely; one-off moves hold their last frame.
  const settle = () => {
    run += 1;
    kit.animations.forEach((a) => {
      if (a.effect.getTiming().iterations === Infinity) { a.cancel(); return; }
      a.pause(); a.currentTime = SHOW_SETTLED_MS;
    });
  };
  settle();
  return {
    settle,
    play() {
      const mine = (run += 1), start = () => { if (mine !== run) return; kit.animations.slice(0, picture).forEach((a) => a.play()); onStart?.(); };
      // Go to the opening pose at once, words first; the picture follows as soon as it has loaded.
      kit.animations.forEach((a) => { a.pause(); a.currentTime = 0; });
      kit.animations.slice(picture).forEach((a) => a.play());
      const loaded = Promise.all(kit.images.map((i) => i.decode().catch(() => {})));
      Promise.race([loaded, new Promise((done) => setTimeout(done, 1500))]).then(start);
    },
    destroy() { run += 1; kit.animations.forEach((a) => a.cancel()); host.replaceChildren(); },
  };
}
