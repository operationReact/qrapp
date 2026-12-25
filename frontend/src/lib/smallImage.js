// The server keeps small copies next to each menu and category photo (see ImageCopies.java).
export const IMAGE_WIDTHS = [240, 480, 1024];
const PHOTO = /^(https:\/\/[^/?#]+\.amazonaws\.com\/(?:locations\/menu-images|categories)\/(?!.*\/motion\/)[^?#]+)\.(?:png|jpe?g)$/i;

function photoBase(src) {
  const match = typeof src === "string" ? PHOTO.exec(src) : null;
  return match && !/\.w\d+$/.test(match[1]) ? match[1] : null;
}

/** Address of the copy that is at least `width` pixels wide, or the original when there is none. */
export function smallImage(src, width = 480) {
  const base = photoBase(src);
  if (!base) return src;
  return `${base}.w${IMAGE_WIDTHS.find((w) => w >= width) ?? IMAGE_WIDTHS.at(-1)}.jpg`;
}

/**
 * Every copy with its width, for an <img srcset>. Together with `sizes` (how wide the photo is shown)
 * the browser picks the copy that stays sharp on that screen: a 3x phone gets a bigger copy than a laptop.
 * Empty when the photo has no copies.
 */
export function imageSrcSet(src) {
  const base = photoBase(src);
  return base ? IMAGE_WIDTHS.map((w) => `${base}.w${w}.jpg ${w}w`).join(", ") : "";
}
