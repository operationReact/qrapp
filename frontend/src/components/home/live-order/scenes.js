// Draws the moving parts of the live order show: fire, herbs, ice, sparks and confetti, plus the small scene in the bar.
// On the full screen the dish, the ticket and the lid are ordinary page elements, so they stay sharp on every phone. Everything costly (fire, glow, shadows, rays) is a ready-made picture,
// so a frame is only a few dozen drawImage calls and cheap phones keep up.

const PI = Math.PI;
const BASE = "/live-order/";
const FILES = { pan: `${BASE}kadhai.webp`, food: `${BASE}rice.webp`, pieces: `${BASE}bits.webp`, flame: `${BASE}fire.webp`, lid: `${BASE}lid.webp` };
export const PICTURES = { pan: FILES.pan, food: FILES.food, lid: FILES.lid };
/** Height of the lid picture for a width of 1. */
const LID = 788 / 1120;
const PIECES = { p1: [0, 0, 140, 107], p2: [142, 0, 130, 125], p3: [274, 0, 112, 126], pea: [388, 0, 44, 44], cor: [434, 0, 120, 91], mint: [556, 0, 160, 75], lime: [718, 0, 130, 91] };
const SIZE = { p1: .15, p2: .14, p3: .12, pea: .042, cor: .13, mint: .17, lime: .15 };
const TOSS = ["p1", "pea", "p2", "cor", "p3", "pea", "mint", "p1", "pea", "lime", "p2", "cor", "p3", "pea"];
const FLAME = { w: 184, h: 128, frames: 32, rate: 20 };
const SERIF = 'Georgia,"Times New Roman",serif';
const SANS = '"Instrument Sans",system-ui,sans-serif';

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const span = (t, a, b) => clamp((t - a) / (b - a));
export const mix = (a, b, k) => a + (b - a) * k;
const easeOut = (x) => 1 - (1 - x) ** 3;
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
// Made over a flame. The rest is chilled, brewed, steamed, packed or simply made fresh.
const FIRE = new Set(["tawa", "hob", "grill", "fry"]);

/** The customer's own photo as a round plate with a gold rim. */
export function plateOf(image, kind) {
  if (!image) return bagPlate();
  return canvasOf(420, 420, (g) => {
    const iron = FIRE.has(kind), rim = iron ? ["#5b4a44", "#1a1210", "#3a2c28"] : ["#fff0c4", "#c98a2c", "#f3cd7c"];
    const q = g.createLinearGradient(0, 0, 420, 420);
    rim.forEach((color, i) => q.addColorStop(i / 2, color));
    g.fillStyle = q; g.beginPath(); g.arc(210, 210, 208, 0, 7); g.fill();
    g.beginPath(); g.arc(210, 210, iron ? 180 : 192, 0, 7); g.clip();
    g.fillStyle = "#fff8ee"; g.fillRect(0, 0, 420, 420);
    const s = 400 / Math.min(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * s, h = image.naturalHeight * s;
    g.drawImage(image, 210 - w / 2, 210 - h / 2, w, h);
  });
}

/** For packets and anything without a photo: a carry bag on a gold rim, not somebody else's food. */
const bagPlate = () => made("bag", () => canvasOf(420, 420, (g) => {
  const q = g.createLinearGradient(0, 0, 420, 420); ["#fff0c4", "#c98a2c", "#f3cd7c"].forEach((color, i) => q.addColorStop(i / 2, color));
  g.fillStyle = q; g.beginPath(); g.arc(210, 210, 208, 0, 7); g.fill();
  g.fillStyle = "#5a0e20"; g.beginPath(); g.arc(210, 210, 192, 0, 7); g.fill();
  g.fillStyle = q; g.beginPath(); g.moveTo(118, 160); g.lineTo(302, 160); g.lineTo(320, 316); g.quadraticCurveTo(320, 330, 306, 330); g.lineTo(114, 330); g.quadraticCurveTo(100, 330, 100, 316); g.closePath(); g.fill();
  g.strokeStyle = "#f3cd7c"; g.lineWidth = 15; g.lineCap = "round"; g.beginPath(); g.arc(210, 160, 46, Math.PI, 0); g.stroke();
}));

/** The paper order ticket. `paper` is blank, `print` holds the words, so they can appear line by line. */
export function ticketOf({ place, spot, call, items, total, paid, cancelled }) {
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
    g.scale(2, 2); g.translate(60, 27); const words = cancelled ? "Cancelled" : paid ? "Paid" : "Pay at stall"; g.strokeStyle = g.fillStyle = cancelled ? "#b3122e" : paid ? "#17713d" : "#b4530a"; g.lineWidth = 3; g.globalAlpha = .88;
    g.beginPath(); g.roundRect(-42, -16, 84, 32, 7); g.stroke(); g.textAlign = "center"; g.font = `700 ${words === "Paid" ? 21 : cancelled ? 15 : 13}px ${SANS}`; g.fillText(words, 0, words === "Paid" ? 7 : 5);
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
  const [sx, sy, sw, sh] = PIECES[name].map((v) => v * 2), h = w * sh / sw; // the map is for the half-size sheet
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

const BEAT = 1.25;
/** How the pan and the rice in it sit at a moment, for a pan `w` wide. The full screen moves page elements with it. */
export function panPose(t, w, toss) {
  const ph = (t / BEAT) % 1;
  return { lift: -Math.max(0, Math.sin((ph - .12) * 2 * PI)) * w * .055 * toss, turn: Math.sin(ph * 2 * PI) * .075 * toss, puff: 1 + .13 * Math.max(0, Math.sin((ph - .1) * 2 * PI)) * toss };
}

function tossed(g, art, t, x, y, w, { toss, reach, lite }) {
  if (toss <= .02) return;
  const count = TOSS.length + (lite ? 14 : 48);
  for (let i = 0; i < count; i++) {
    const rice = i >= TOSS.length, start = .2 + rnd(i + 2) * .2 + (i % 3 === 1 ? .45 : 0);
    const q = (((t / BEAT) - start) % 1 + 1) % 1, p = q / (.62 + .2 * rnd(i + 6));
    if (p > 1) continue;
    const x0 = (rnd(i + 1) - .5) * .5 * w, x1 = (rnd(i + 11) - .5) * .62 * w + x0 * .3;
    const top = w * ((rice ? .3 : .36) + .48 * rnd(i + 8)) * toss * reach, px = x + mix(x0, x1, p), py = y - w * .15 - 4 * top * p * (1 - p);
    const alpha = clamp(p * 8 - .3) * clamp((1 - p) * 8 - .3) * clamp(toss * 3);
    if (rice) {
      g.save(); g.globalAlpha *= alpha; g.translate(px, py); g.rotate(rnd(i) * 7 + t * 9 * (rnd(i + 3) - .5));
      g.fillStyle = i % 3 ? "#f6c64a" : "#fff3d2"; g.beginPath(); g.ellipse(0, 0, w * .021, w * .0052, 0, 0, 7); g.fill(); g.restore();
    } else piece(g, art, TOSS[i], px, py, w * SIZE[TOSS[i]] * (1 + .25 * Math.sin(p * PI)), (rnd(i + 4) - .5) * 11 * p + rnd(i) * 6, alpha, TOSS[i] === "pea" ? 1 : .72 + .28 * Math.abs(Math.cos(p * 6 + i)));
  }
}

/** The copper pan, in the layers the full screen needs: what is behind it, and what is in front of it. */
const panBack = (g, art, t, x, y, w, { heat, done }) => {
  glow(g, x, y + w * .2, w * .85, "#ff6a14", .4 * heat * (.88 + .12 * Math.sin(t * 13) * Math.sin(t * 7.3)));
  if (!done) burner(g, x, y + w * .36, w, 1);
  fire(g, art, t, x, y + w * .385, w * 1.08, w * .66, heat, false, 0, w > 200);
};
const panFront = (g, art, t, x, y, w, s) => {
  tossed(g, art, t, x, y, w, s);
  g.save(); g.globalAlpha *= .75; fire(g, art, t, x, y + w * .4, w * .8, w * .3, s.heat, true, .7, w > 200); g.restore();
  embers(g, t, x, y + w * .2, w * .95, w * .95, s.lite ? 9 : 24, w * .006 + .5, s.heat);
  steam(g, t, x, y - w * .12, w * .7, w * .62, s.lite ? 4 : 8, .2 * s.heat);
};

/** The customer's own item, with what is happening to it around it. `busy` is 0 while it waits its turn. */
function orbit(g, art, t, x, y, r, { kind, busy, lite }, front) {
  // Herbs for food, ice for cold drinks. They come once the kitchen starts.
  const count = busy < .05 || kind === "pack" || kind === "cup" ? 0 : lite ? 6 : 11;
    for (let i = 0; i < count; i++) {
      const a = t * (.9 + .25 * rnd(i)) + i / count * 2 * PI, near = Math.sin(a) > 0;
      if (near !== front) continue;
      const d = r * (1.18 + .22 * rnd(i + 3)), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * .34 - Math.sin(t * 1.7 + i) * r * .2 + (rnd(i + 5) - .5) * r * .9;
      const s = r * (.15 + .1 * rnd(i + 8)) * (near ? 1.15 : .85), alpha = busy;
      if (kind !== "cold") piece(g, art, i % 2 ? "cor" : "mint", px, py, s * 1.6, a * 2, alpha, Math.cos(a * 2 + i));
      else if (i % 4 === 0) piece(g, art, i % 8 ? "mint" : "lime", px, py, s * 2, a, alpha, Math.cos(a + i));
      else {
        g.save(); g.globalAlpha *= alpha; g.translate(px, py); g.rotate(a * 1.3 + i); const q = g.createLinearGradient(-s, -s, s, s);
        q.addColorStop(0, "#ffffff"); q.addColorStop(.45, "#d3f0f8d9"); q.addColorStop(1, "#7fc4dcc9"); g.fillStyle = q; g.strokeStyle = "#ffffffe6"; g.lineWidth = 1;
        g.beginPath(); g.roundRect(-s * .6, -s * .6, s * 1.2, s * 1.2, s * .28); g.fill(); g.stroke();
        g.fillStyle = "#ffffffb0"; g.beginPath(); g.roundRect(-s * .4, -s * .42, s * .5, s * .16, s * .08); g.fill(); g.restore();
      }
    }
}
export const isOverFire = (kind) => FIRE.has(kind);
const ownBack = (g, art, t, x, y, r, s) => {
  if (FIRE.has(s.kind)) {
    glow(g, x, y + r * .3, r * 1.7, "#ff6a14", .45 * s.heat);
    fire(g, art, t, x, y + r * 1.32, r * 2.9, r * 2.5, s.heat, false, 0, r > 70);
  } else glow(g, x, y, r * 1.7, s.kind === "cold" ? "#7fd0e6" : "#ffb84a", .2 + .16 * s.heat);
  orbit(g, art, t, x, y, r, { ...s, busy: s.heat }, false);
};
const ownFront = (g, art, t, x, y, r, { kind, heat: busy, lite, ...s }) => {
  const hot = FIRE.has(kind);
  orbit(g, art, t, x, y, r, { ...s, kind, busy, lite }, true);
  if (hot) {
    g.save(); g.globalAlpha *= .8; fire(g, art, t, x, y + r * 1.38, r * 2, r * .8, busy, true, .7, r > 70); g.restore();
    embers(g, t, x, y + r * .7, r * 2.2, r * 2, (lite ? 6 : 16) * (kind === "fry" ? 2 : 1), 1.2, busy);
  }
  if (hot || kind === "cup" || kind === "steam") steam(g, t, x, y - r * .3, r * 1.5, r * 1.5, (lite ? 4 : 8) * (kind === "steam" ? 2 : 1), (kind === "steam" ? .6 : .3) * busy);
  if (s.done || ["cup", "pack", "fresh"].includes(kind)) sparkle(g, t, x, y, r * 1.35, lite ? 6 : 14, Math.max(.3, busy));
};

const sparkle = (g, t, x, y, r, count, alpha) => {
  for (let i = 0; i < count; i++) {
    const p = (t * (.3 + .3 * rnd(i)) + rnd(i + 9)) % 1, a = rnd(i + 2 + Math.floor(t * (.3 + .3 * rnd(i)) + rnd(i + 9))) * 2 * PI;
    glow(g, x + Math.cos(a) * r * (.8 + .3 * rnd(i + 5)), y + Math.sin(a) * r * (.7 + .3 * rnd(i + 6)), 3 + 5 * rnd(i + 7), "#ffdf95", alpha * Math.sin(PI * p));
  }
};

/** The lid held over up to three plates (or the pan), small, for the bar. */
function served(g, art, t, x, floor, w, plates) {
  if (plates) {
    const [size, spread] = [[.64, 0], [.64, 0], [.52, .22], [.42, .3]][plates.length], places = plates.length === 2 ? [-1, 1] : [0, -1, 1];
    plates.map((plate, i) => [plate, places[i]]).reverse().forEach(([plate, side]) => {
      const big = size * (plates.length === 3 && !side ? 1.2 : 1) * w; g.drawImage(plate, x + side * spread * w - big / 2, floor - big, big, big);
    });
  } else g.drawImage(art.pan, x - w * .46, floor - w * .54, w * .92, w * .92 * 700 / 1200);
  g.save(); g.translate(x + w * .03, floor - w * .66 + Math.sin(t * 2.6) * w * .025); g.rotate(-.2); g.drawImage(art.lid, -w * .41, -w * .82 * LID / 2, w * .82, w * .82 * LID); g.restore();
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

const clip = (g) => { g.fillStyle = "#e7b95c"; g.beginPath(); g.roundRect(-9, -9, 18, 24, 4); g.fill(); g.fillStyle = "#8a5a1c"; g.beginPath(); g.arc(0, 3, 3, 0, 7); g.fill(); };

// ---- the three places it plays

/** This item is finished. */
const tickMark = (g, x, y) => {
  g.save(); g.translate(x, y); g.fillStyle = "#fff"; g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill(); g.fillStyle = "#0a7a46"; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill();
  g.strokeStyle = "#fff"; g.lineWidth = 2.6; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(-4.6, .4); g.lineTo(-1.4, 3.7); g.lineTo(4.9, -3.4); g.stroke(); g.restore();
};

/** The picture in the bar above the menu. (0,0) is the bar's top left corner; the drawing may rise 100px above it. */
export function drawBar(g, art, t, s) {
  const pop = overshoot(span(s.since, 0, .55)), x = 62;
  g.save();
  if (s.step === 2) {
    glow(g, x, 44, 56, "#ffffff", .5, false);
    g.translate(x, 80); g.scale(pop, pop); g.translate(-x, -80);
    served(g, art, t, x, 77, 112, s.plates);
    sparkle(g, t, x, 26, 52, 7, .9);
  } else if (s.step === 1) {
    g.translate(x, 84); g.scale(pop, pop); g.translate(-x, -84);
    const now = { ...s, toss: s.done ? 0 : clamp(s.since * 1.5), heat: s.done ? 0 : 1, reach: .6, lite: true };
    if (s.kind === "pan") {
      const w = 118, y = 34, h = w * 700 / 1200, { lift, turn, puff } = panPose(t, w, now.toss);
      panBack(g, art, t, x, y, w, now);
      g.save(); g.translate(x, y + lift); g.rotate(turn); g.drawImage(art.pan, -w / 2, -h / 2, w, h); g.translate(0, h * .02); g.scale(1, puff); g.drawImage(art.food, -w / 2, -h * .52, w, h); g.restore();
      panFront(g, art, t, x, y, w, now);
    } else {
      const r = 39, y = 38;
      ownBack(g, art, t, x, y, r, now);
      g.save(); g.translate(x, y + Math.sin(t * 2.2) * 1.4); g.rotate(s.kind === "cold" ? Math.sin(t * 2.2) * .05 : 0); g.drawImage(s.plate, -r, -r, 2 * r, 2 * r); g.restore();
      ownFront(g, art, t, x, y, r, now);
    }
    if (s.done) tickMark(g, x + 32, 62);
  } else {
    glow(g, x, 46, 40, "#ffb84a", .3, false);
    g.translate(x, -12); g.scale(pop, pop); g.rotate(Math.sin(t * 2.3) * .09);
    ticket(g, s.ticket, 0, 50, .43, 0, 1, 1); g.scale(.6, .6); clip(g);
  }
  g.restore();
}

/**
 * The full screen, behind (`front` false) and in front of the page elements. `dish` is the middle and width of the dish on screen.
 * Ready: seconds into the reveal come in `since`; a reopened screen starts at the end of it.
 */
export function drawStage(g, art, t, s, dish, front) {
  const { x, y, w } = dish;
  if (s.step < 2) {
    const now = { ...s, toss: s.step && !s.done ? clamp(s.turned * 1.5) : 0, heat: s.step && !s.done ? clamp(s.turned * 2.5) : 0, reach: s.reach };
    if (s.kind === "pan") (front ? panFront : panBack)(g, art, t, x, y, w, now);
    else (front ? ownFront : ownBack)(g, art, t, x, y, w / 2, now);
    return;
  }
  const r = s.since;
  if (!front) {
    const wave = (r - REVEAL.land) / .6, floor = y + w * .5;
    if (wave > 0 && wave < 1) { g.strokeStyle = `rgba(255,226,150,${1 - wave})`; g.lineWidth = 5 * (1 - wave) + .5; g.beginPath(); g.ellipse(x, floor, 40 + 300 * easeOut(wave), 14 + 90 * easeOut(wave), 0, 0, 7); g.stroke(); }
    return;
  }
  confetti(g, art, r - REVEAL.lift - .15, x, y, s.lite ? 45 : 110, s.height + 20);
  embers(g, t, x, s.height - 60, s.width, s.height * .8, s.lite ? 8 : 22, 1.7, span(r, REVEAL.lift, REVEAL.lift + 1));
}
/** Seconds: the lid lands, then lifts. The same times are in live-order.css. */
export const REVEAL = { land: .5, lift: 1.35 };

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
 * follows the canvas size (at most `sharp` pixels per point), and drops detail on a phone that cannot keep up. With `still` it draws one picture only.
 */
export function play(canvas, draw, { fps = 30, still = null, sharp = 2 } = {}) {
  const g = canvas.getContext("2d");
  let frame = 0, last = 0, clock = 0, slow = 0, gap = 1000 / fps, lite = false, width = 0, height = 0;
  const measure = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, lite ? Math.min(sharp, 1.5) : sharp);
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
