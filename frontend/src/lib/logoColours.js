/** Reads a company's colours from its logo, so its building looks like it belongs to that company. */
const hex = ([r, g, b]) => `#${[r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const light = ([r, g, b]) => (r * 299 + g * 587 + b * 114) / 1000, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const vivid = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
const WINE = [77, 11, 28], GOLD = [179, 124, 39], NIGHT = [26, 26, 24];

/** `pixels` is RGBA. Gives the wall, window, dark and signboard colours. */
export function logoColours(pixels) {
  const groups = new Map(); let ink = 0, pale = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 200) continue;
    const c = [pixels[i], pixels[i + 1], pixels[i + 2]];
    ink++;
    if (light(c) > 225 && vivid(c) < 40) { pale++; continue; }
    const key = (c[0] >> 4) << 8 | (c[1] >> 4) << 4 | c[2] >> 4, group = groups.get(key) || { n: 0, sum: [0, 0, 0] };
    group.n++; c.forEach((v, k) => { group.sum[k] += v; }); groups.set(key, group);
  }
  // Neighbouring shades count as one colour, and the biggest group names it.
  const found = [];
  for (const { n, sum } of [...groups.values()].sort((a, b) => b.n - a.n)) {
    const colour = sum.map(v => v / n), near = found.find(other => far(other.colour, colour) < 48);
    if (near) near.n += n; else if (found.length < 24) found.push({ colour, n });
  }
  const real = found.filter(({ n }) => n > ink * .01).sort((a, b) => b.n - a.n), black = c => light(c) < 48 && vivid(c) < 40;
  const strong = real.filter(({ colour }) => !black(colour) && vivid(colour) > 30), pick = strong[0]?.colour || real.find(({ colour }) => !black(colour))?.colour;
  let main = pick || [59, 66, 82];
  // The wall has to stand out from the dark sky behind it, and from the white signboard above it.
  if (light(main) > 190) main = mix(main, [0, 0, 0], .25);
  if (far(main, WINE) < 45 || light(main) < 34) main = mix(main, [255, 255, 255], .2);
  const second = strong.slice(1).map(({ colour }) => colour).find(colour => far(colour, main) > 70 && light(colour) > 60);
  const dark = real.map(({ colour }) => colour).find(black) || (far(main, NIGHT) > 90 ? mix(main, [0, 0, 0], .68) : NIGHT);
  // A logo made only of white needs something dark behind it.
  const board = ink && pale / ink > .9 ? mix(main, [0, 0, 0], .35) : [255, 255, 255];
  return { main: hex(main), accent: hex(second || GOLD), dark: hex(dark), board: hex(board) };
}
