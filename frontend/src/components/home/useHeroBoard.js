import { useEffect, useState } from "react";

const BOARD = { width: 360, height: 183 };

/** Hero cards are drawn on a 360 by 183 board and scaled to the space they get. */
export default function useHeroBoard(area) {
  const [size, setSize] = useState(null);
  useEffect(() => {
    const node = area.current;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = node;
      if (!w || !h) return;
      const scale = Math.min(w / BOARD.width, h / BOARD.height), left = (w - BOARD.width * scale) / 2;
      setSize(old => (old && Math.abs(old.scale - scale) < .001 && old.left === left ? old : { scale, left, wide: w > BOARD.width * scale * 1.25 }));
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(node);
    return () => observer?.disconnect();
  }, [area]);
  return size;
}
