/**
 * The picture of the partnership: the Bro & Bro building and the partner's building, joined by one food court.
 * One drawing for the partner's page, the admin page and the animations in the emails. Each company keeps its own colours.
 */
export const VIEW = { x: 0, y: 6, width: 600, height: 440 };
export const DEFAULT_THEME = { logo: null, ratio: 3.6, name: "", main: "#7a2138", accent: "#b37c27", dark: "#2b0c15", board: "#ffffff" };
/** An operator's building: the same size and shape as ours, in green, with their name. The person in front is a cook. */
export const operatorTheme = name => ({ even: true, name: (name || "").trim() || "Your kitchen", main: "#0f6a52", accent: "#f0c97a", dark: "#07382b", board: "#ffffff" });
const RED = "#c9102f", RED_DARK = "#8e0b22", GOLD = "#f0c97a", PALE = "#ffe7b0", INK = "#241a1c", DEEP = "#350613", BROWN = "#6b3216", SKIN = "#e9b48a", HAIR = "#4a2512";

const clamp = x => Math.max(0, Math.min(1, x)), part = (t, from, to) => clamp((t - from) / (to - from));
const out = x => 1 - (1 - x) ** 4, smooth = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2, spring = x => x <= 0 ? 0 : 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const greet = t => t > 0 && t < .9 ? Math.sin(t / .9 * Math.PI * 3) * 2.2 * (1 - t / .9) : 0;

/** Where everything is at one moment. Numbers go from 0 to 1. */
const REST = { apart: 0, court: 1, bridge: 1, windows: 1, lit: 1, counters: 1, ribbon: 0, cut: 0, walk: 0, shake: 0, pump: 0, confetti: 0, crowd: 0, words: 1, sign: "Your new food court" };
export const POSES = {
  plan: { ...REST, bridge: 0, windows: .2, lit: 0, counters: 0 },
  terms: { ...REST, bridge: 0, windows: .4, lit: 0, counters: 0 },
  company: { ...REST, windows: .6, counters: 0 },
  bank: { ...REST, windows: .75 },
  accept: { ...REST, windows: .85, ribbon: 1 },
  soon: { ...REST, walk: 1, shake: 1, sign: "Opening soon" },
  open: { ...REST, walk: 1, shake: 1, crowd: 1, sign: "Now open" },
  together: { ...REST, walk: 1, shake: 1 },
};
export const FILMS = {
  invite: { length: 5.5, at: t => ({ ...REST, apart: 1 - out(part(t, .1, 1.25)), court: smooth(part(t, 1.15, 1.95)), words: part(t, 1.95, 2.25), bridge: smooth(part(t, 1.75, 2.35)), windows: part(t, 2.15, 3.6), lit: smooth(part(t, 2.3, 3)), counters: smooth(part(t, 2.6, 3.2)), walk: part(t, 2.7, 3.9), shake: spring(part(t, 3.85, 4.2)), pump: greet(t - 4.2), confetti: part(t, 4.15, 5.4) }) },
  soon: { length: 4.2, at: t => ({ ...REST, windows: .85 + .15 * part(t, 1, 2), ribbon: 1, cut: smooth(part(t, .7, 1.6)), walk: part(t, 1.4, 2.8), shake: spring(part(t, 2.75, 3.1)), pump: greet(t - 3.1), confetti: part(t, 1, 3), sign: t < 1 ? REST.sign : "Opening soon" }) },
  open: { length: 3, at: t => ({ ...REST, walk: 1, shake: 1, crowd: part(t, .4, 1.3), confetti: part(t, .6, 2.8), sign: "Now open" }) },
};

/** Only on the page: both buildings arrive and the plan of the food court is drawn. */
export const PAGE_FILMS = { ...FILMS, arrive: { length: 2.4, at: t => ({ ...POSES.terms, apart: 1 - out(part(t, .1, 1.5)), court: smooth(part(t, 1.2, 2.1)), words: part(t, 2, 2.3), windows: .4 * part(t, 1.1, 2.3) }) } };

const safe = value => String(value ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const box = (x, y, w, h, fill, more = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`;

/** Some windows are always dark; the rest come on in an order that looks random but never changes. */
function tower(x, y, columns, rows, seed, [wall, dark, light, bright]) {
  const width = 204, across = (width - 24) / columns, down = (316 - y) / rows;
  let svg = box(x, y, width, 330 - y, wall) + box(x, y, width, 5, dark);
  for (let i = 0; i < columns * rows; i++) {
    const place = [x + 15 + (i % columns) * across, y + 16 + Math.floor(i / columns) * down, across - 6, down - 7];
    svg += box(...place, dark, 'rx="1.5"');
    if ((i * 29 + seed * 3) % 10 < 7) svg += box(...place, (i * 13 + seed) % 11 ? light : bright, `rx="1.5" opacity="0" data-window="${((i * 37 + seed) % 97 / 97).toFixed(3)}"`);
  }
  return svg;
}

function half(x, counters, lamps, colour) {
  const outline = `fill="none" stroke-width="1.4"`, plan = stroke => counters.map(q => `<g ${outline} stroke="${stroke}"><rect x="${q}" y="350" width="90" height="12" rx="2"/><rect x="${q + 4}" y="362" width="82" height="20"/><rect x="${q}" y="382" width="90" height="30" rx="2"/></g>`).join("");
  const lamp = (cord, shade, edge) => lamps.map(q => `<path d="M${q} 327v9" stroke="${cord}" stroke-width="1.6"/><path d="M${q - 8} 344a8 8 0 0 1 16 0z" fill="${shade}" stroke="${edge}" stroke-width="1.3"/>`).join("");
  return box(x, 300, 276, 140, DEEP) + `<g data-part="unlit">${lamp(GOLD, DEEP, GOLD)}<g data-part="plan">${plan(GOLD)}</g></g>`
    + `<g data-part="lit">${box(x, 326, 276, 114, PALE)}${box(x, 424, 276, 16, "#e3b45f")}${lamp(BROWN, RED, RED)}<g data-part="plan">${plan(BROWN)}</g></g>`
    + `<g data-part="counters">${counters.map(q => box(q, 350, 90, 12, colour, 'rx="2"') + [0, 1, 2, 3].map(n => box(q + 6 + n * 22.5, 350, 11, 12, "#fff")).join("") + box(q + 4, 362, 82, 20, "#fff")
      + `<circle cx="${q + 30}" cy="369" r="5.5" fill="${HAIR}"/><path d="M${q + 22} 382v-2a8 8 0 0 1 16 0v2z" fill="${colour}"/>` + box(q + 48, 367, 30, 2.6, INK) + box(q + 48, 373, 20, 2.6, INK) + box(q, 382, 90, 30, colour, 'rx="2"') + box(q, 382, 90, 3, "#fff", 'opacity=".4"')).join("")}</g>`
    + box(x, 300, 276, 27, GOLD);
}

function person(x, side, suit, walk, reach, cook) {
  const step = Math.sin(walk * Math.PI) * 9, foot = 440, hip = foot - Math.abs(Math.sin(walk * Math.PI)) * 2 - 34, neck = hip - 30, handX = x + side * (10 + reach * 17), handY = neck + 27 - reach * 7;
  const limb = (d, colour, width) => `<path d="${d}" stroke="${colour}" stroke-width="${width}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const leg = d => limb(`M${x} ${hip}L${x + d * .55} ${hip + 17}L${x + d} ${foot - (d * side < 0 ? Math.abs(d) * .25 : 0)}`, INK, 8.5);
  return leg(step || 3.5) + leg(-step || -3.5) + limb(`M${x - side * 3} ${neck + 6}L${x - side * 9} ${neck + 19}L${x - side * 7 + step * .4} ${neck + 31}`, suit, 7.5)
    + `<path d="M${x - 11} ${hip + 3}V${neck + 9}a10 10 0 0 1 10-10h2a10 10 0 0 1 10 10V${hip + 3}z" fill="${suit}"/><path d="M${x + side} ${neck - 1}h${side * 7}l${-side * 2.5} 13z" fill="#fff"/><circle cx="${x + side}" cy="${neck - 11}" r="8.6" fill="${HAIR}"/>`
    + (cook ? `<path d="M${x + side - 8.5} ${neck - 14}v-7a6.5 6.5 0 0 1 2.5-12.5 7 7 0 0 1 12 0 6.5 6.5 0 0 1 2.5 12.5v7z" fill="#fff"/><path d="M${x + side - 8.5} ${neck - 15.5}h17" stroke="${GOLD}" stroke-width="2"/>` : "")
    + limb(`M${x + side * 3} ${neck + 7}L${x + side * (8 + reach * 5)} ${neck + 19 - reach * 2}L${handX} ${handY}`, suit, 7.5) + `<circle cx="${handX}" cy="${handY}" r="3.9" fill="${SKIN}"/>`;
}

function confetti(c, accent) {
  if (c <= 0 || c >= 1) return "";
  return Array.from({ length: 34 }, (_, i) => {
    const angle = -Math.PI * (.06 + .88 * i / 33), far = 110 + (i * 47) % 110, x = 300 + Math.cos(angle) * far * out(c) * 1.5, y = 360 + Math.sin(angle) * far * out(c) * 1.35 + 80 * c * c;
    return box(x.toFixed(1), y.toFixed(1), 6, 9, [GOLD, "#ff6c86", "#fff", accent][i % 4], `rx="1" opacity="${1 - part(c, .65, 1)}" transform="rotate(${i * 50 + c * 300} ${x.toFixed(1)} ${y.toFixed(1)})"`);
  }).join("");
}

/** The partner's sign: their logo untouched, or their name when there is no logo. */
function board({ logo, ratio, name, main, board: colour }) {
  if (logo) {
    const width = Math.min(212, 62 * ratio), height = width / ratio, whole = [Math.max(92, width + 22), Math.max(46, height + 20)];
    return box(450 - whole[0] / 2, 136 - whole[1], ...whole, colour, 'rx="8"') + `<image href="${safe(logo)}" x="${450 - width / 2}" y="${136 - whole[1] / 2 - height / 2}" width="${width}" height="${height}"/>`;
  }
  const words = (name || "Your company").slice(0, 26), size = Math.min(32, 340 / words.length);
  return box(334, 80, 232, 56, "#ffffff", 'rx="8"') + `<text x="450" y="${108 + size * .35}" text-anchor="middle" font-size="${size}" font-weight="700" fill="${main}">${safe(words)}</text>`;
}

/** The same sign on both roofs: our logo on ours, their name on theirs, on two lines when it is long. */
function sign(x, posts, inside) { return `<path d="M${x - 58} 130v26M${x + 58} 130v26" stroke="${posts}" stroke-width="5"/>${box(x - 102, 50, 204, 86, "#ffffff", 'rx="10"')}${inside}`; }
export function nameLines(name) {
  const words = name.slice(0, 44).trim().split(/\s+/), all = words.join(" ");
  if (words.length < 2 || all.length <= 9) return [all];
  // Split where the two lines come out closest in length.
  return words.slice(1).map((_, n) => [words.slice(0, n + 1).join(" "), words.slice(n + 1).join(" ")]).sort((a, b) => Math.max(...a.map(l => l.length)) - Math.max(...b.map(l => l.length)))[0];
}
function evenSigns(t) {
  const lines = nameLines(t.name), size = Math.min(lines.length > 1 ? 30 : 36, 320 / Math.max(...lines.map(line => line.length))), gap = size * 1.12;
  return [sign(150, GOLD, `<image href="${safe(t.ours || "/email/logo-red.png")}" x="109" y="57" width="82" height="72"/>`),
    sign(450, t.accent, lines.map((line, n) => `<text x="450" y="${(93 + size * .35 + (n - (lines.length - 1) / 2) * gap).toFixed(1)}" text-anchor="middle" font-size="${size.toFixed(1)}" font-weight="700" fill="${t.main}">${safe(line)}</text>`).join(""))];
}

/** The whole picture, before it is posed. */
export function sceneMarkup(theme) {
  const t = { ...DEFAULT_THEME, ...theme }, bow = side => `<path d="M${300 - side * 3} 385c${-side * 26}-38${side > 0 ? "" : " "}${-side * 66}-34 ${-side * 62}-6 ${side * 3} 24 ${side * 40} 20 ${side * 62} 6z" fill="#e8214a" stroke="${RED_DARK}" stroke-width="1.5"/><path d="M${300 - side * 4} 392l${-side * 30} 48 ${side * 16}-4 ${side * 9} 6 ${side * 13}-46z" fill="${RED}"/>`;
  const roofs = t.even ? evenSigns(t) : [`<path d="M122 128v42M178 128v42" stroke="${GOLD}" stroke-width="4"/><image href="${safe(t.ours || "/email/logo-white.png")}" x="92" y="54" width="116" height="100.5"/>`, `<path d="M412 130v26M488 130v26" stroke="${t.accent}" stroke-width="5"/>${board(t)}`];
  return `<g data-part="left">${roofs[0]}${t.even ? tower(48, 152, 6, 8, 11, [RED, RED_DARK, GOLD, PALE]) : tower(48, 168, 6, 7, 11, [RED, RED_DARK, GOLD, PALE])}</g>`
    + `<g data-part="right">${roofs[1]}${tower(348, 152, 6, 8, 5, [t.main, t.dark, t.accent, t.even ? PALE : "#ffffff"])}</g>`
    + `<g data-part="bridge-left">${box(0, 206, 48, 34, GOLD)}${box(0, 203, 48, 4, "#fff")}${box(0, 239, 48, 4, "#fff")}</g><g data-part="bridge-right">${box(-48, 206, 48, 34, GOLD)}${box(-48, 203, 48, 4, "#fff")}${box(-48, 239, 48, 4, "#fff")}</g>`
    + `<g data-part="bridge-windows">${[0, 1, 2, 3, 4, 5].map(n => box(258 + n * 14.6, 213, 10.5, 19, "#4d0b1c", 'rx="1"')).join("")}</g>`
    + `<g data-part="court-left">${half(24, [44, 148], [89, 193], RED)}</g><g data-part="court-right">${half(300, [362, 466], [407, 511], t.main)}</g>`
    + `<text data-part="sign" x="300" y="318.5" text-anchor="middle" font-size="13.5" font-weight="700" fill="#4d0b1c"></text>`
    + `<g data-part="crowd">${[[52, "#1f4596"], [150, "#0f5b47"], [214, "#6a3ba0"], [392, "#0f5b47"], [455, "#1f4596"], [548, "#6a3ba0"]].map(([x, colour]) => `<circle cx="${x}" cy="398" r="7.5" fill="${HAIR}"/><path d="M${x - 11} 440v-22a11 11 0 0 1 22 0v22z" fill="${colour}"/>`).join("")}</g>`
    + box(0, 440, 600, 6, "#2b0610") + `<g data-part="people"></g>`
    + `<g data-part="ribbon-left">${box(12, 376, 288, 18, "#e0193c")}${box(12, 376, 288, 3, "#ff6c86")}${bow(1)}</g><g data-part="ribbon-right">${box(300, 376, 288, 18, "#e0193c")}${box(300, 376, 288, 3, "#ff6c86")}${bow(-1)}</g>`
    + `<rect data-part="knot" x="288" y="373" width="24" height="25" rx="6" fill="#f0355a" stroke="${RED_DARK}" stroke-width="1.5"/><g data-part="confetti"></g>`;
}

/** Moves the parts of a drawn picture. `svg` holds the markup above. */
export function pose(svg, at, theme) {
  const all = name => svg.querySelectorAll(`[data-part="${name}"]`), one = name => svg.querySelector(`[data-part="${name}"]`);
  const set = (name, key, value) => { for (const node of all(name)) node.setAttribute(key, value); }, show = (name, value) => set(name, "opacity", value);
  set("left", "transform", `translate(${-340 * at.apart} 0)`); set("right", "transform", `translate(${340 * at.apart} 0)`);
  for (const node of svg.querySelectorAll("[data-window]")) node.setAttribute("opacity", clamp((at.windows - node.dataset.window * .8) / .2));
  set("bridge-left", "transform", `translate(252 0) scale(${at.bridge} 1)`); set("bridge-right", "transform", `translate(348 0) scale(${at.bridge} 1)`); show("bridge-windows", part(at.bridge, .9, 1));
  set("court-left", "transform", `translate(${-300 * (1 - at.court)} 0)`); set("court-right", "transform", `translate(${300 * (1 - at.court)} 0)`);
  show("lit", at.lit); show("unlit", 1 - at.lit); show("counters", at.counters); show("plan", 1 - at.counters);
  one("sign").textContent = at.sign; show("sign", at.words); show("crowd", at.crowd);
  const accent = theme?.accent || DEFAULT_THEME.accent, w = 1 - (1 - at.walk) ** 1.6, pace = at.walk > 0 && at.walk < 1 ? at.walk * 6 : 0;
  one("people").innerHTML = at.walk > 0 ? person(58 + w * 215.5, 1, INK, pace, at.shake) + person(542 - w * 215.5, -1, theme?.even ? "#fff" : theme?.main || DEFAULT_THEME.main, pace, at.shake, theme?.even) : "";
  set("people", "transform", `translate(0 ${at.pump * .3})`);
  const gone = at.ribbon * (1 - part(at.cut, .7, 1));
  for (const [side, name] of [[1, "left"], [-1, "right"]]) { set(`ribbon-${name}`, "transform", `rotate(${side * at.cut * 70} ${300 - side * 290} 385) translate(0 ${at.cut * 20})`); show(`ribbon-${name}`, gone); }
  show("knot", at.cut > 0 ? 0 : at.ribbon);
  one("confetti").innerHTML = confetti(at.confetti, accent);
}

/** Halfway between two poses, for moving smoothly from one step to the next. */
export function between(from, to, t) {
  const s = smooth(clamp(t));
  return Object.fromEntries(Object.keys(to).map(key => [key, typeof to[key] === "number" ? from[key] + (to[key] - from[key]) * s : t < .5 ? from[key] : to[key]]));
}
