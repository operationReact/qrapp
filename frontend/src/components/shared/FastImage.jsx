import { useState } from "react";
import { imageSrcSet, smallImage } from "@/lib/smallImage";

/**
 * An <img> for food photos that loads a right-sized copy instead of the 1.5-2 MB original.
 * `sizes` says how wide the photo appears on screen (CSS, e.g. "96px" or "(max-width: 640px) 100vw, 640px");
 * the browser then picks the copy that stays sharp for that screen's pixel density.
 * Falls back to the original if the copies aren't there yet.
 */
export default function FastImage({ src, sizes = "(max-width: 640px) 50vw, 320px", onError, ...props }) {
  const [missing, setMissing] = useState(null);
  const srcSet = missing === src ? "" : imageSrcSet(src);
  const current = srcSet ? smallImage(src, 1024) : src;
  return (
    <img
      decoding="async"
      {...props}
      src={current}
      srcSet={srcSet || undefined}
      sizes={srcSet ? sizes : undefined}
      onError={(event) => {
        if (srcSet) setMissing(src);
        else onError?.(event);
      }}
    />
  );
}
