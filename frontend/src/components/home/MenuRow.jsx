import PropTypes from "prop-types";
import { useEffect, useRef } from "react";

/**
 * A row of dishes to swipe through. It glides freely and stops where the finger's push ends.
 * The photos of the whole row load as it comes near the screen, so none pop in halfway through a swipe.
 */
export default function MenuRow({ label, single = false, count, children }) {
  const row = useRef(null);
  useEffect(() => {
    const node = row.current;
    if (!node || !window.IntersectionObserver) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      node.querySelectorAll('img[loading="lazy"]').forEach((image) => { image.loading = "eager"; });
    }, { rootMargin: "300px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [count, label]);
  return <div ref={row} className={`customer-menu-rail${single ? " bb-single-rail" : ""}`} role="region" aria-label={label} tabIndex={0}>{children}</div>;
}
MenuRow.propTypes = { label: PropTypes.string.isRequired, single: PropTypes.bool, count: PropTypes.number, children: PropTypes.node };
