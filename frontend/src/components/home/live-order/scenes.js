// Draws the live order show on a canvas. Everything costly (fire, glow, shadows, rays) is a ready-made picture,
// so a frame is only a few dozen drawImage calls and cheap phones keep up.

const PI = Math.PI;
const BASE = "/live-order/";
const FILES = {
  pan: `${BASE}pan.webp`, food: `${BASE}food.webp`, pieces: `${BASE}pieces.webp`, flame: `${BASE}flame.webp`,
  lid: "/premium-artwork/combo-golden-lid.webp", meal: "/premium-artwork/combo-meal-premium.webp",
};
const PIECES = { p1: [0, 0, 140, 107], p2: [142, 0, 130, 125], p3: [274, 0, 112, 126], pea: [388, 0, 44, 44], cor: [434, 0, 120, 91], mint: [556, 0, 160, 75], lime: [718, 0, 130, 91] };
const SIZE = { p1: .15, p2: .14, p3: .12, pea: .042, cor: .13, mint: .17, lime: .15 };
const TOSS = ["p1", "pea", "p2", "cor", "p3", "pea", "mint", "p1", "pea", "lime", "p2", "cor", "p3", "pea"];
const FLAME = { w: 120, h: 84, frames: 32, rate: 20 };
const SERIF = 'Georgia,"Times New Roman",serif';
const SANS = '"Instrument Sans",system-ui,sans-serif';

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const span = (t, a, b) => clamp((t - a) / (b - a));
export const mix = (a, b, k) => a + (b - a) * k;
const easeOut = (x) => 1 - (1 - x) ** 3;
const easeInOut = (x) => (x < .5 ? 4 * x ** 3 : 1 - ((-2 * x + 2) ** 3) / 2);
const overshoot = (x) => 1 + 2.3 * (x - 1) ** 3 + 1.3 * (x - 1) ** 2;
const rnd = (i) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

// ---- pictures
let loading;
export function loadShow() {
  loading ??= Promise.all(Object.entries(FILES).map(async ([name, src]) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return [name, image];
  })).then(Object.fromEntries).catch((error) => { loading = undefined; throw error; });
  return loading;
}

const canvasOf = (w, h, draw) => {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext("2d"));
  return canvas;
};
const cache = new Map();
const made = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const glowOf = (color) => made(`glow${color}`, () => canvasOf(128, 128, (g) => {
  const q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, `${color}ff`); q.addColorStop(.35, `${color}77`); q.addColorStop(1, `${color}00`);
  g.fillStyle = q; g.fillRect(0, 0, 128, 128);
}));
const raysOf = (k) => made(`rays${k}`, () => canvasOf(512, 512, (g) => {
  g.translate(256, 256);
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * 2 * PI + rnd(i + k * 40) * .2, w = .05 + .07 * rnd(i + k * 30), r = 256 * (.7 + .3 * rnd(i));
    const q = g.createRadialGradient(0, 0, 10, 0, 0, r);
    q.addColorStop(0, "rgba(255,196,96,.3)"); q.addColorStop(1, "rgba(255,190,80,0)");
    g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 256, a - w, a + w); g.fill();
  }
}));

/** The customer's own photo as a round plate with a gold rim. */
export function plateOf(image, kind) {
  return canvasOf(420, 420, (g) => {
    const rim = kind === "tawa" ? ["#5b4a44", "#1a1210", "#3a2c28"] : ["#fff0c4", "#c98a2c", "#f3cd7c"];
    const q = g.createLinearGradient(0, 0, 420, 420);
    rim.forEach((color, i) => q.addColorStop(i / 2, color));
    g.fillStyle = q; g.beginPath(); g.arc(210, 210, 208, 0, 7); g.fill();
    g.beginPath(); g.arc(210, 210, kind === "tawa" ? 180 : 192, 0, 7); g.clip();
    g.fillStyle = "#fff8ee"; g.fillRect(0, 0, 420, 420);
    const s = 400 / Math.min(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * s, h = image.naturalHeight * s;
    g.drawImage(image, 210 - w / 2, 210 - h / 2, w, h);
  });
}

/** The paper order ticket. `paper` is blank, `print` holds the words, so they can appear line by line. */
export function ticketOf({ place, spot, call, items, total, paid }) {
  const W = 196, H = 226, S = 2.4, PAD = 10, X = 17;
  const sheet = (draw) => canvasOf((W + PAD * 2) * S, (H + PAD * 2 + 8) * S, (g) => { g.scale(S, S); g.translate(PAD, PAD); draw(g); });
  const fit = (g, text, width) => { let t = String(text); if (g.measureText(t).width <= width) return t; while (t.length > 1 && g.measureText(`${t}…`).width > width) t = t.slice(0, -1); return `${t.trimEnd()}…`; };
  const paper = sheet((g) => {
    g.shadowColor = "#0007"; g.shadowBlur = 16; g.shadowOffsetY = 6;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, H);
    for (let i = 0; i < 14; i++) { g.lineTo(W - (i + .5) * W / 14, H + 8); g.lineTo(W - (i + 1) * W / 14, H); }
    g.closePath();
    const q = g.createLinearGradient(0, 0, W, H); q.addColorStop(0, "#fffaf0"); q.addColorStop(1, "#f6e4c4");
    g.fillStyle = q; g.fill(); g.shadowColor = "transparent"; g.fillStyle = "#7d0d25"; g.fillRect(0, 0, W, 9);
  });
  const print = sheet((g) => {
    const line = (text, y, size, color, weight, width = W - 2 * X, font = SANS) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.fillText(fit(g, text, width), X, y); };
    line(place, 39, 15, "#3a1218", 700);
    if (spot) line(spot, 57, 13, "#6d4a48", 500);
    line(call, 107, call.length > 4 ? 36 : 46, "#7d0d25", 700, W - 2 * X, SERIF);
    g.strokeStyle = "#b99a78"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X, 124); g.lineTo(W - X, 124); g.stroke();
    const shown = items.length > 3 ? items.slice(0, 2) : items;
    shown.forEach((item, i) => line(`${item.quantity}  ${item.name}`, 146 + i * 19, 14, "#3a1218", 600));
    if (items.length > 3) line(`+ ${items.length - 2} more`, 146 + 38, 14, "#6d4a48", 600);
    line("Total", 211, 14.5, "#3a1218", 700);
    if (total != null) { g.textAlign = "right"; g.fillText(`₹${Number(total).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`, W - X, 211); }
  });
  const stamp = canvasOf(240, 110, (g) => {
    g.scale(2, 2); g.translate(60, 27); g.strokeStyle = g.fillStyle = paid ? "#17713d" : "#b4530a"; g.lineWidth = 3; g.globalAlpha = .88;
    g.beginPath(); g.roundRect(-42, -16, 84, 32, 7); g.stroke(); g.textAlign = "center"; g.font = `700 ${paid ? 21 : 13}px ${SANS}`; g.fillText(paid ? "Paid" : "Pay at stall", 0, paid ? 7 : 5);
  });
  return { paper, print, stamp, w: W, h: H, s: S, pad: PAD };
}

// ---- small helpers that need the context
const glow = (g, x, y, r, color, alpha = 1, add = true) => {
  if (alpha <= 0.01) return;
  g.save(); if (add) g.globalCompositeOperation = "lighter"; g.globalAlpha *= clamp(alpha);
  g.drawImage(glowOf(color), x - r, y - r, 2 * r, 2 * r); g.restore();
};
const piece = (g, art, name, x, y, w, turn, alpha, squash = 1) => {
  const [sx, sy, sw, sh] = PIECES[name], h = w * sh / sw;
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.rotate(turn); g.scale(squash, 1);
  g.drawImage(art.pieces, sx, sy, sw, sh, -w / 2, -h / 2, w, h); g.restore();
};
const fire = (g, art, t, x, y, w, h, power, flip, shift, add) => {
  if (power <= .02) return;
  const f = Math.floor((t + shift) * FLAME.rate) % FLAME.frames;
  g.save(); if (add) g.globalCompositeOperation = "lighter"; g.globalAlpha *= clamp(power * 1.2); g.imageSmoothingQuality = "medium";
  g.translate(x, y); g.scale(flip ? -1 : 1, 1);
  g.drawImage(art.flame, (f % 8) * FLAME.w, Math.floor(f / 8) * FLAME.h, FLAME.w, FLAME.h, -w / 2, -h * clamp(.4 + power * .6), w, h * clamp(.4 + power * .6)); g.restore();
};
function embers(g, t, x, y, w, h, count, size, alpha) {
  if (alpha <= .02) return;
  g.save(); g.globalCompositeOperation = "lighter";
  for (let i = 0; i < count; i++) {
    const p = (t * (.35 + rnd(i) * .45) + rnd(i + 50)) % 1, s = size * (.5 + rnd(i + 7)) * (1 - p * .5);
    glow(g, x + (rnd(i + 9) - .5) * w * (1 + p * .5) + Math.sin(p * 7 + i) * w * .05, y - h * p * (.6 + .4 * rnd(i + 3)), s * 3.2, i % 3 ? "#ff9a2e" : "#ffd98a", alpha * Math.sin(PI * p) * (.7 + .3 * Math.sin(t * 20 + i)));
  }
  g.restore();
}
const steam = (g, t, x, y, w, h, count, alpha) => {
  for (let i = 0; i < count; i++) {
    const p = (t * (.22 + rnd(i) * .12) + rnd(i + 20)) % 1;
    glow(g, x + (rnd(i + 4) - .5) * w * .6 + Math.sin(p * 5 + i * 2 + t * .5) * w * .12 * p, y - h * p, w * (.14 + .28 * p), "#fff0e1", alpha * Math.sin(PI * p) * .5, false);
  }
};
const rays = (g, t, x, y, r, alpha) => {
  if (alpha <= .01) return;
  g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha *= clamp(alpha); g.translate(x, y);
  for (const k of [0, 1]) { g.save(); g.rotate(t * (k ? -.16 : .11)); g.drawImage(raysOf(k), -r, -r, 2 * r, 2 * r); g.restore(); }
  g.restore();
};
const confetti = (g, art, t, x, y, count, floor) => {
  if (t < 0 || t > 5.5) return;
  for (let i = 0; i < count; i++) {
    const a = -PI / 2 + (rnd(i) - .5) * 2.5, k = (1 - Math.exp(-1.5 * t)) / 1.5, v = 230 + 330 * rnd(i + 5);
    const px = x + Math.cos(a) * v * k + Math.sin(t * 2 + i) * 8, py = y + Math.sin(a) * v * k + 42 * t * t * (.5 + .5 * rnd(i + 2));
    if (py > floor) continue;
    const alpha = clamp(5.2 - t);
    if (i % 9 === 0) { piece(g, art, "mint", px, py, 26, t * 2 + i, alpha, Math.cos(t * 3 + i)); continue; }
    g.save(); g.globalAlpha *= alpha; g.translate(px, py); g.rotate(i + t * (2 + rnd(i) * 4)); g.scale(1, Math.cos(t * (6 + 6 * rnd(i + 1)) + i));
    const s = 3 + 4 * rnd(i + 8); g.fillStyle = ["#ffe6a8", "#e9b64e", "#fff6dd", "#d9203f", "#f4c96b"][i % 5]; g.fillRect(-s, -s * .55, s * 2, s * 1.1); g.restore();
  }
};

function burner(g, x, y, w, alpha) {
  if (alpha <= 0) return;
  g.save(); g.globalAlpha *= clamp(alpha);
  g.fillStyle = "#2b201d"; g.beginPath(); g.ellipse(x, y + w * .03, w * .36, w * .055, 0, 0, 7); g.fill();
  g.fillStyle = "#0c0605"; g.beginPath(); g.ellipse(x, y + w * .018, w * .32, w * .04, 0, 0, 7); g.fill();
  g.fillStyle = "#ffb14a";
  for (let i = 0; i < 22; i++) { const a = i / 11 * PI; g.beginPath(); g.ellipse(x + Math.cos(a) * w * .29, y + w * .018 + Math.sin(a) * w * .033, w * .007, w * .005, 0, 0, 7); g.fill(); }
  g.restore();
}

/** The copper pan on the fire. `toss` 0..1 throws the food, `heat` 0..1 is the flame, `reach` how high it flies. */
function pan(g, art, t, x, y, w, { toss, heat, reach, lite }) {
  const beat = 1.25, ph = (t / beat) % 1, h = w * 630 / 1080;
  glow(g, x, y + w * .2, w * .95, "#ff6a14", .4 * heat * (.88 + .12 * Math.sin(t * 13) * Math.sin(t * 7.3)));
  burner(g, x, y + w * .36, w, heat > 0 ? 1 : 0);
  fire(g, art, t, x, y + w * .385, w * 1.08, w * .66, heat, false, 0, w > 200);
  const fly = (front) => {
    const count = TOSS.length + (lite ? 14 : 48);
    for (let i = 0; i < count; i++) {
      if ((i % 5 === 0) !== front) continue;
      const rice = i >= TOSS.length, start = .2 + rnd(i + 2) * .2 + (i % 3 === 1 ? .45 : 0);
      const q = ((ph - start) % 1 + 1) % 1, p = q / (.62 + .2 * rnd(i + 6));
      if (p > 1) continue;
      const x0 = (rnd(i + 1) - .5) * .5 * w, x1 = (rnd(i + 11) - .5) * .62 * w + x0 * .3;
      const top = w * ((rice ? .3 : .36) + .48 * rnd(i + 8)) * toss * reach, px = x + mix(x0, x1, p), py = y - w * .12 - 4 * top * p * (1 - p);
      const alpha = clamp(p * 9) * clamp((1 - p) * 9) * clamp(toss * 3);
      if (rice) {
        g.save(); g.globalAlpha *= alpha; g.translate(px, py); g.rotate(rnd(i) * 7 + t * 9 * (rnd(i + 3) - .5));
        g.fillStyle = i % 3 ? "#f6c64a" : "#fff3d2"; g.beginPath(); g.ellipse(0, 0, w * .021, w * .0052, 0, 0, 7); g.fill(); g.restore();
      } else piece(g, art, TOSS[i], px, py, w * SIZE[TOSS[i]] * (1 + .25 * Math.sin(p * PI)), (rnd(i + 4) - .5) * 11 * p + rnd(i) * 6, alpha, TOSS[i] === "pea" ? 1 : .72 + .28 * Math.abs(Math.cos(p * 6 + i)));
    }
  };
  if (toss > .02) fly(false);
  g.save(); g.translate(x, y - Math.max(0, Math.sin((ph - .12) * 2 * PI)) * w * .055 * toss); g.rotate(Math.sin(ph * 2 * PI) * .075 * toss);
  g.drawImage(art.pan, -w / 2, -h / 2, w, h);
  g.translate(0, h * .02); g.scale(1, 1 + .13 * Math.max(0, Math.sin((ph - .1) * 2 * PI)) * toss); g.drawImage(art.food, -w / 2, -h * .52, w, h); g.restore();
  if (toss > .02) fly(true);
  g.save(); g.globalAlpha *= .75; fire(g, art, t, x, y + w * .4, w * .8, w * .3, heat, true, .7, w > 200); g.restore();
  embers(g, t, x, y + w * .2, w * .95, w * .95, lite ? 9 : 24, w * .006 + .5, heat);
  steam(g, t, x, y - w * .12, w * .7, w * .62, lite ? 4 : 8, .2 * Math.max(heat, .3));
}

/** The customer's own item: on a tawa, chilled, brewing or being packed. */
function own(g, art, t, x, y, r, { kind, plate, busy, lite }) {
  const bob = Math.sin(t * 2.2) * r * .035 * busy;
  if (kind === "tawa") {
    glow(g, x, y + r * .3, r * 2, "#ff6a14", .45 * busy);
    fire(g, art, t, x, y + r * 1.32, r * 2.9, r * 2.5, busy, false, 0, r > 70);
  } else glow(g, x, y, r * 1.9, kind === "cold" ? "#7fd0e6" : "#ffb84a", .32 * busy);
  const orbit = (front) => {
    const count = kind === "pack" || kind === "cup" ? 0 : lite ? 6 : 11;
    for (let i = 0; i < count; i++) {
      const a = t * (.9 + .25 * rnd(i)) + i / count * 2 * PI, near = Math.sin(a) > 0;
      if (near !== front) continue;
      const d = r * (1.18 + .22 * rnd(i + 3)), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * .34 - Math.sin(t * 1.7 + i) * r * .2 + (rnd(i + 5) - .5) * r * .9;
      const s = r * (.15 + .1 * rnd(i + 8)) * (near ? 1.15 : .85), alpha = busy * (near ? 1 : .65);
      if (kind === "tawa") piece(g, art, i % 2 ? "cor" : "mint", px, py, s * 1.6, a * 2, alpha, Math.cos(a * 2 + i));
      else if (i % 4 === 0) piece(g, art, i % 8 ? "mint" : "lime", px, py, s * 2, a, alpha, Math.cos(a + i));
      else {
        g.save(); g.globalAlpha *= alpha * .9; g.translate(px, py); g.rotate(a * 1.3 + i); const q = g.createLinearGradient(-s, -s, s, s);
        q.addColorStop(0, "#ffffff"); q.addColorStop(.5, "#c9ecf6cc"); q.addColorStop(1, "#8fd3eaaa"); g.fillStyle = q; g.strokeStyle = "#ffffffcc"; g.lineWidth = 1;
        g.beginPath(); g.roundRect(-s * .6, -s * .6, s * 1.2, s * 1.2, s * .28); g.fill(); g.stroke(); g.restore();
      }
    }
  };
  orbit(false);
  g.save(); g.translate(x, y + bob); g.rotate(kind === "cold" ? Math.sin(t * 2.2) * .05 * busy : Math.sin(t * 9) * .008 * busy);
  if (plate) g.drawImage(plate, -r, -r, 2 * r, 2 * r); g.restore();
  orbit(true);
  if (kind === "tawa") { g.save(); g.globalAlpha *= .8; fire(g, art, t, x, y + r * 1.38, r * 2, r * .8, busy, true, .7, r > 70); g.restore(); embers(g, t, x, y + r * .7, r * 2.2, r * 2, lite ? 6 : 16, 1.2, busy); }
  if (kind === "tawa" || kind === "cup") steam(g, t, x, y - r * .3, r * 1.5, r * 1.5, lite ? 4 : 8, .3 * busy);
  if (kind === "cup" || kind === "pack") sparkle(g, t, x, y, r * 1.35, lite ? 6 : 14, busy);
}

const sparkle = (g, t, x, y, r, count, alpha) => {
  for (let i = 0; i < count; i++) {
    const p = (t * (.3 + .3 * rnd(i)) + rnd(i + 9)) % 1, a = rnd(i + 2 + Math.floor(t * (.3 + .3 * rnd(i)) + rnd(i + 9))) * 2 * PI;
    glow(g, x + Math.cos(a) * r * (.8 + .3 * rnd(i + 5)), y + Math.sin(a) * r * (.7 + .3 * rnd(i + 6)), 3 + 5 * rnd(i + 7), "#ffdf95", alpha * Math.sin(PI * p));
  }
};

/** Golden lid: `open` 0 shut .. 1 lifted, over the feast or over the customer's own item. */
function served(g, art, t, x, y, w, open, plate) {
  const lidW = w * .99, lidH = lidW * 282 / 447;
  const h = plate ? w * .62 : w * 521 / 760, floor = y + h * (plate ? .42 : .27), lidY = floor - lidH / 2 - open * w * .62;
  g.save();
  if (open < .98) { g.beginPath(); const cut = lidY + lidH * .36 - Math.max(0, open - .6) * w * 1.2; g.rect(x - w, cut, 2 * w, w * 3); g.clip(); }
  if (plate) {
    const base = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); base.addColorStop(0, "#c98a2c"); base.addColorStop(.5, "#ffe6a8"); base.addColorStop(1, "#a86a1c");
    g.fillStyle = base; g.beginPath(); g.ellipse(x, floor + w * .025, w * .5, w * .1, 0, 0, 7); g.fill();
    g.fillStyle = "#143c30"; g.beginPath(); g.ellipse(x, floor, w * .49, w * .09, 0, 0, 7); g.fill();
    g.drawImage(plate, x - w * .33, floor - w * .63, w * .66, w * .66);
  } else g.drawImage(art.meal, x - w / 2, y - h / 2, w, h);
  g.restore();
  g.save(); g.translate(x - open * w * .03, lidY); g.rotate(-open * .3); g.drawImage(art.lid, -lidW / 2, -lidH / 2, lidW, lidH); g.restore();
}

function ticket(g, paper, x, y, scale, turn, printed, stamped, squash = 1) {
  const { w, h, s, pad } = paper;
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(scale, scale * squash);
  const at = (canvas, part = 1) => { if (part > 0) g.drawImage(canvas, 0, 0, canvas.width, canvas.height * part, -w / 2 - pad, -h / 2 - pad, canvas.width / s, canvas.height / s * part); };
  at(paper.paper); at(paper.print, clamp(printed));
  if (stamped > 0) { const k = mix(2.6, 1, easeOut(stamped)); g.translate(46, -26); g.rotate(-.22); g.scale(k, k); g.globalAlpha *= clamp(stamped * 2); g.drawImage(paper.stamp, -46, -21, 92, 42); }
  g.restore();
}

/** The spark at the burning end of the gold line. */
export function spark(g, t, x, y, scale = 1) {
  glow(g, x, y, 17 * scale, "#ffb03a", 1, false); glow(g, x, y, 7 * scale, "#ffffff", 1, false);
  g.save(); g.strokeStyle = "#ffd27a"; g.lineWidth = 1.1 * scale;
  for (let i = 0; i < 14; i++) {
    const turn = t * (2 + rnd(i)) + rnd(i + 3), q = turn % 1, a = -PI / 2 + (rnd(i + Math.floor(turn)) - .5) * 3.6, r = (3 + q * 15) * scale;
    g.globalAlpha = 1 - q; g.beginPath(); g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r + q * q * 6); g.lineTo(x + Math.cos(a) * (r + 4 * scale), y + Math.sin(a) * (r + 4 * scale) + q * q * 8); g.stroke();
  }
  g.restore();
}

function brassRail(g, x, y, w) {
  const q = g.createLinearGradient(0, y - 5, 0, y + 5); q.addColorStop(0, "#8a5a1c"); q.addColorStop(.4, "#ffe6a8"); q.addColorStop(1, "#7a4a14");
  g.fillStyle = q; g.fillRect(x, y - 4.5, w, 9);
}
const clip = (g) => { g.fillStyle = "#e7b95c"; g.beginPath(); g.roundRect(-9, -9, 18, 24, 4); g.fill(); g.fillStyle = "#8a5a1c"; g.beginPath(); g.arc(0, 3, 3, 0, 7); g.fill(); };

const busyScene = (g, art, t, x, y, w, s) => (s.kind === "pan"
  ? pan(g, art, t, x, y, w, s)
  : s.kind === "lid" ? (sparkle(g, t, x, y, w * .5, 10, 1), served(g, art, t, x, y, w * .9, 0, null))
    : own(g, art, t, x, y, w * .36, { ...s, busy: Math.max(.35, s.heat) }));

// ---- the three places it plays

/** The bar above the menu. (0,0) is its top left corner on screen; the drawing may rise 100px above it. */
export function drawBar(g, art, t, s) {
  const pop = overshoot(span(s.since, 0, .55)), x = 62;
  g.save();
  if (s.step === 2) {
    glow(g, x, 40, 74, "#ffffff", .55, false);
    g.translate(x, 80); g.scale(pop, pop); g.translate(-x, -80);
    served(g, art, t, x, 40, 112, .5 + .045 * Math.sin(t * 2.6), s.plate);
    sparkle(g, t, x, 26, 52, 7, .9);
  } else if (s.step === 1) {
    g.translate(x, 84); g.scale(pop, pop); g.translate(-x, -84);
    busyScene(g, art, t, x, s.kind === "pan" ? 34 : 36, 118, { ...s, toss: clamp(s.since * 1.5), heat: 1, reach: .6, lite: true });
  } else if (s.ticket) {
    glow(g, x, 40, 66, "#ffb84a", .3, false);
    g.translate(x, -12); g.scale(pop, pop); g.rotate(Math.sin(t * 2.3) * .09);
    ticket(g, s.ticket, 0, 50, .43, 0, 1, 1); g.scale(.6, .6); clip(g);
  }
  g.restore();
  if (s.step < 2) spark(g, t, s.spark.x, s.spark.y, .85);
}

/** The full screen. `view` is in design units 360 wide: {w,h,top,bottom} is the free area above the words. */
export function drawStage(g, art, t, s, view) {
  const cx = view.w / 2, room = view.bottom - view.top;
  const kitchen = (gone, rise) => {
    const w = Math.min(312, room * .66, view.w * .88), py = mix(view.bottom - w * .47, view.top + room * .5, rise);
    const scale = Math.min(.68, (room - w * .82) / 250);
    if (scale > .3) {
      g.save(); g.translate(0, -300 * gone); brassRail(g, 0, view.top + 6, view.w);
      g.translate(cx, view.top + 8); g.rotate(Math.sin(t * 2.1) * .045); ticket(g, s.ticket, 0, 118 * scale + 5, scale, 0, 1, 1); clip(g); g.restore();
    }
    const enter = s.step === 2 ? 1 : easeOut(span(s.since, 0, .6)), lit = s.step > 0;
    g.save(); g.globalAlpha *= 1 - span(gone, .85, 1);
    busyScene(g, art, t, cx, py, w * mix(.5, 1, enter) * mix(1, .84, rise), { ...s, toss: lit ? (s.step === 2 ? 1 : clamp(s.since * 1.5)) * (1 - gone) : 0, heat: (lit ? 1 : .32) * (1 - gone), reach: Math.min(1, room / 420), lite: s.lite });
    g.restore();
  };
  if (s.step < 2) { kitchen(0, 0); spark(g, t, s.spark.x, s.spark.y, 1.15); return; }

  // Ready. r: seconds into the reveal; a reopened screen starts at the end of it.
  const r = s.since, LAND = .5, LIFT = 1.35, lift = easeInOut(span(r, LIFT, LIFT + 1));
  const w = Math.min(336, view.w * .93, room * .98), y = view.bottom - w * .37, floor = y + w * .18;
  if (r < LAND + .02) kitchen(span(r, 0, LAND), easeInOut(span(r, 0, LAND)));
  rays(g, t, cx, y, 460, lift * .8); glow(g, cx, y, 270, "#ffa53a", .42 * lift);
  const hush = span(r, LAND + .25, LIFT) * (1 - span(r, LIFT, LIFT + .4));
  rays(g, t * 3, cx, floor - w * .08, 330 * hush, hush * .8); glow(g, cx, floor - w * .06, 60 + 160 * hush, "#ffc24a", .85 * hush);
  if (r < LAND) {
    const f = span(r, .12, LAND) ** 2, lw = w * .99, lh = lw * 282 / 447, end = y + w * 521 / 760 * .27 - lh / 2;
    g.save(); g.translate(cx, mix(-lh, end, f)); g.rotate((1 - f) * .25); g.drawImage(art.lid, -lw / 2, -lh / 2, lw, lh); g.restore();
  } else {
    const e = r - LAND, wave = e / .6, bounce = e < .35 ? -Math.abs(Math.sin(e / .35 * PI)) * 7 * (1 - e / .35) : 0;
    if (wave < 1) { g.strokeStyle = `rgba(255,226,150,${1 - wave})`; g.lineWidth = 5 * (1 - wave) + .5; g.beginPath(); g.ellipse(cx, floor, 40 + 300 * easeOut(wave), 14 + 90 * easeOut(wave), 0, 0, 7); g.stroke(); }
    if (e < .35) glow(g, cx, floor - 30, 260, "#ffe2a0", .8 * (1 - e / .35));
    const tremble = lift === 0 ? Math.sin(t * 62) * 1.6 * span(r, LAND + .25, LIFT) : 0;
    served(g, art, t, cx + tremble, y + bounce + (lift === 1 ? Math.sin(t * 1.7) * 3 : 0), w * (1 + .05 * Math.sin(PI * lift)), lift, s.plate);
    if (lift > .2) steam(g, t, cx, y - w * .12, w * .8, w * .6, s.lite ? 4 : 8, .22);
  }
  const flash = span(r, LIFT + .05, LIFT + .3) * (1 - span(r, LIFT + .3, LIFT + 1)); glow(g, cx, y, 440, "#fff0c0", flash * .9);
  confetti(g, art, r - LIFT - .15, cx, y, s.lite ? 45 : 110, view.h + 20);
  embers(g, t, cx, view.h - 100, view.w, view.h * .8, s.lite ? 8 : 22, 1.7, lift);
}

export const INTRO_SECONDS = 3.7;
/** The ticket drops in, prints, is stamped and flies to the bar. `to` is the middle of the bar's picture. */
export function drawIntro(g, art, t, s, view) {
  const FLY = 2.55, cx = view.w / 2, cy = view.h * .45;
  const dim = .62 * span(t, 0, .4) * (1 - span(t, FLY + .1, FLY + .7));
  g.fillStyle = `rgba(24,6,8,${dim})`; g.fillRect(0, 0, view.w, view.h);
  const drop = span(t, .1, .8), f = span(t, FLY, FLY + .65), k = f * f * (3 - 2 * f), arc = Math.sin(f * PI), side = view.to.x < cx ? 1 : -1;
  glow(g, cx, cy, 250, "#ffb84a", .38 * drop * (1 - f), false);
  if (f > 0) for (let i = 0; i < 26; i++) {
    const b = clamp(f - i * .016), q = b * b * (3 - 2 * b), bend = Math.sin(b * PI);
    glow(g, mix(cx, view.to.x, q) + bend * 70 * side + (rnd(i) - .5) * 22, mix(cy, view.to.y, q) - bend * 110 + (rnd(i + 9) - .5) * 22, 10 * (1 - i / 30), "#ffc65a", .85 * (1 - i / 26), false);
  }
  if (f < 1) ticket(g, s.ticket, f ? mix(cx, view.to.x, k) + arc * 70 * side : cx, f ? mix(cy, view.to.y, k) - arc * 110 : mix(-190, cy, overshoot(drop)),
    mix(1.28, .12, k), f ? f * 5.6 * side : Math.sin((t - .1) * 7) * Math.exp(-(t - .1) * 1.9) * .3, span(t, .55, 1.65), span(t, 1.75, 1.95));
  const burst = span(t, FLY + .6, FLY + 1.1);
  if (burst > 0 && burst < 1) for (let i = 0; i < 26; i++) { const a = rnd(i) * 7, r = easeOut(burst) * (40 + 60 * rnd(i + 2)); glow(g, view.to.x + Math.cos(a) * r, view.to.y + Math.sin(a) * r * .8, 7, "#ffcf6a", 1 - burst, false); }
}

/**
 * Runs `draw(g, seconds, {width, height, lite})` on a canvas until the returned function is called. It pauses with the page,
 * follows the canvas size, and drops detail on a phone that cannot keep up. With `still` it draws one picture only.
 */
export function play(canvas, draw, { fps = 30, still = null } = {}) {
  const g = canvas.getContext("2d");
  let frame = 0, last = 0, clock = 0, slow = 0, gap = 1000 / fps, lite = false, width = 0, height = 0;
  const measure = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, lite ? 1.25 : 2);
    width = canvas.clientWidth; height = canvas.clientHeight;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  };
  const paint = (seconds) => {
    if (!width || !height) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0); draw(g, seconds, { width, height, lite });
  };
  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    if (now - last < 1000 / fps - 4) return;
    const step = Math.min(now - last, 100); last = now; gap = gap * .96 + step * .04; clock += step / 1000;
    const before = performance.now(); paint(clock); const cost = performance.now() - before;
    slow = slow * .95 + cost * .05;
    if (!lite && (slow > 11 || gap > 1600 / fps)) { lite = true; measure(); }
  };
  const start = () => { cancelAnimationFrame(frame); if (still == null && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } };
  const resized = new ResizeObserver(() => { measure(); paint(still ?? clock); });
  measure(); resized.observe(canvas); paint(still ?? 0); start();
  document.addEventListener("visibilitychange", start);
  return () => { cancelAnimationFrame(frame); resized.disconnect(); document.removeEventListener("visibilitychange", start); };
}
