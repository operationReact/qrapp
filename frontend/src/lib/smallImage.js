// The server keeps small copies next to each menu and category photo (see ImageCopies.java).
export const IMAGE_WIDTHS = [240, 480, 1024];
const PHOTO = /^(https:\/\/[^/?#]+\.amazonaws\.com\/(?:locations\/menu-images|categories)\/(?!.*\/motion\/)[^?#]+)\.(?:png|jpe?g)$/i;

/** Address of the copy that is at least `width` pixels wide, or the original when there is none. */
export function smallImage(src, width = 480) {
  const match = typeof src === "string" ? PHOTO.exec(src) : null;
  if (!match || /\.w\d+$/.test(match[1])) return src;
  return `${match[1]}.w${IMAGE_WIDTHS.find((w) => w >= width) ?? IMAGE_WIDTHS.at(-1)}.jpg`;
}
