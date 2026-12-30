import { useEffect } from "react";

/** Paints the phone's status bar in the colour of this page's header, for as long as the page is open. */
export function usePageColor(color) {
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]'), before = meta?.content;
    if (!before) return undefined;
    const paint = value => { meta.content = value; window.Capacitor?.Plugins?.StatusBar?.setBackgroundColor?.({ color: value })?.catch?.(() => {}); };
    paint(color);
    return () => paint(before);
  }, [color]);
}
