/** iPhone and iPad, in the app or in a browser. Newer iPads say they are a Mac, but no Mac has a touch screen. */
export const isAppleTouch = (nav = navigator) => /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);

/**
 * iOS zooms the page into any field whose text is under 16px, and never zooms back, which pushes the right side
 * off the screen. A largest scale of 1 stops that for every field, whatever its text size. Safari still lets
 * people pinch to zoom. Android is left alone: it does not do this, and there the setting would block pinching.
 */
export function stopFocusZoom(doc = document, nav = navigator) {
  const viewport = doc.querySelector('meta[name="viewport"]');
  if (!viewport || !isAppleTouch(nav) || /maximum-scale/.test(viewport.content)) return;
  viewport.content += ", maximum-scale=1";
}
