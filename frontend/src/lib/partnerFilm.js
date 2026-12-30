import { applyPalette, GIFEncoder, quantize } from "gifenc";
import { logoColours } from "./logoColours";
import { DEFAULT_THEME, FILMS, pose, sceneMarkup, VIEW } from "./partnerScene";

const WIDTH = 720, HEIGHT = Math.round(WIDTH * VIEW.height / VIEW.width), GAP = 70, SKY = "#4d0b1c", FONT = "Arial, Helvetica, sans-serif";

const dataUrl = blob => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });
const picture = async url => { const image = new Image(); image.src = url; await image.decode(); return image; };

/** The colours and shape of a logo, with the logo itself ready to be drawn anywhere. */
export async function themeFrom(blob, name) {
  if (!blob) return { ...DEFAULT_THEME, name };
  const logo = await dataUrl(blob), image = await picture(logo), scale = Math.min(1, 320 / Math.max(image.naturalWidth, image.naturalHeight)), canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const c = canvas.getContext("2d", { willReadFrequently: true }); c.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { logo, name, ratio: Number((image.naturalWidth / image.naturalHeight).toFixed(3)), ...logoColours(c.getImageData(0, 0, canvas.width, canvas.height).data) };
}

/** Changes when the logo, the name or the drawing changes, so old pictures are never reused by mistake. */
export const madeFrom = partner => `v1|${partner.storedLogoUrl || partner.logoUrl || ""}|${partner.displayName}`;

/** The same for an operator, whose building only carries their name. */
export const operatorMadeFrom = name => `v1|${name.trim()}`;

/**
 * Draws the three email animations. The first frame is the finished picture, for mail apps that show only one.
 * Pixels that didn't change are left out, which keeps each file small.
 */
export async function drawFilms(theme, onProgress = () => {}) {
  const ours = await dataUrl(await (await fetch(theme.even ? "/email/logo-red.png" : "/email/logo-white.png")).blob()), full = { ...theme, ours };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg"); svg.setAttribute("viewBox", `${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`); svg.setAttribute("width", WIDTH); svg.setAttribute("height", HEIGHT); svg.setAttribute("font-family", FONT);
  svg.innerHTML = sceneMarkup(full);
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d", { willReadFrequently: true }), writer = new XMLSerializer();
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const shoot = async at => {
    pose(svg, at, full);
    const url = URL.createObjectURL(new Blob([writer.serializeToString(svg)], { type: "image/svg+xml" }));
    try { const image = await picture(url); c.fillStyle = SKY; c.fillRect(0, 0, WIDTH, HEIGHT); c.drawImage(image, 0, 0, WIDTH, HEIGHT); } finally { URL.revokeObjectURL(url); }
    return c.getImageData(0, 0, WIDTH, HEIGHT).data;
  };
  await shoot(FILMS.invite.at(9)); await new Promise(resolve => setTimeout(resolve, 120)); // Safari draws pictures inside an SVG only from the second time.
  const total = Object.values(FILMS).reduce((sum, film) => sum + Math.ceil(film.length * 1000 / GAP) + 1, 0), films = {};
  let done = 0;
  for (const [name, { length, at }] of Object.entries(FILMS)) {
    const last = await shoot(at(length + 4)), sample = new Uint8ClampedArray(last.length * 2);
    sample.set(last); sample.set(await shoot(at(length * .45)), last.length);
    const palette = quantize(sample, 127, { format: "rgb565" }), clear = palette.length, gif = GIFEncoder();
    const add = (pixels, before, delay) => {
      const now = applyPalette(pixels, palette, "rgb565");
      let frame = now;
      if (before) { frame = now.slice(); for (let i = 0; i < now.length; i++) if (now[i] === before[i]) frame[i] = clear; }
      gif.writeFrame(frame, WIDTH, HEIGHT, before ? { delay, transparent: true, transparentIndex: clear, dispose: 1 } : { palette: [...palette, [0, 0, 0]], delay, dispose: 1, repeat: 0 });
      return now;
    };
    let before = add(last, null, 60);
    const count = Math.ceil(length * 1000 / GAP);
    for (let i = 0; i <= count; i++) {
      before = add(await shoot(at(i === count ? length + 4 : i * GAP / 1000)), before, i === count ? 5000 : GAP);
      onProgress(++done / total);
      if (i % 6 === 0) await new Promise(resolve => setTimeout(resolve)); // Lets the screen show the progress.
    }
    gif.finish();
    films[name] = new Blob([gif.bytes()], { type: "image/gif" });
  }
  return films;
}
