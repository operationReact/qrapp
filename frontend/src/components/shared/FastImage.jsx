import { useState } from "react";
import { smallImage } from "@/lib/smallImage";

/** An <img> that loads a small copy of a food photo, and the original if that copy isn't there yet. */
export default function FastImage({ src, width = 480, onError, ...props }) {
  const [missing, setMissing] = useState(null);
  const small = smallImage(src, width);
  const current = missing === src ? src : small;
  return (
    <img
      decoding="async"
      {...props}
      src={current}
      onError={(event) => {
        if (current !== src) setMissing(src);
        else onError?.(event);
      }}
    />
  );
}
